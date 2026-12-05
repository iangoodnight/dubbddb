import type { EagerResult } from 'neo4j-driver';

import { createDatabase } from '@dubbddb/db';
import { Logger, runOnce } from 'graphile-worker';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { cypher } from '../src/cypher.ts';
import { createGraph } from '../src/driver.ts';
import { applySchema } from '../src/schema.ts';
import { type GraphSyncJob, syncEntity } from '../src/sync.ts';
import { graphTasks } from '../src/worker.ts';

const databaseUrl = inject('databaseUrl');
const database = createDatabase(databaseUrl);
const graph = createGraph(inject('graphConnection'));
const discard = (): undefined => undefined;
const silent = new Logger(() => discard);

afterAll(async () => {
  await Promise.all([database.destroy(), graph.close()]);
});

/**
Runs every queued job, the way the worker would, then returns. A job that fails
is retried later rather than reported, so this fails the test instead.
*/
async function runJobs(): Promise<void> {
  await runOnce({
    connectionString: databaseUrl,
    logger: silent,
    taskList: graphTasks(database, graph),
  });
  const { rows } = await sql<{
    key: string;
    last_error: string;
  }>`
    select key, last_error from graphile_worker.jobs
    where last_error is not null
  `.execute(database);
  if (rows.length > 0) {
    throw new Error(`Graph sync jobs failed: ${JSON.stringify(rows)}`);
  }
}

/**
Inserts one fictional credit with everything it references, and commits.
*/
async function seed() {
  return database.transaction().execute(async (transaction) => {
    const work = await transaction
      .insertInto('work')
      .values({ medium: 'anime', title: 'Example Saga', title_language: 'en' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const production = await transaction
      .insertInto('production')
      .values({ language: 'en', name: 'English dub', work_id: work.id })
      .returning('id')
      .executeTakeFirstOrThrow();
    const person = await transaction
      .insertInto('person')
      .values({ name: 'Ada Placeholder', name_language: 'en' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const character = await transaction
      .insertInto('character')
      .values({ name: 'Captain Example', name_language: 'en' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const source = await transaction
      .insertInto('source')
      .values({ title: 'Example Saga, end credits' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const credit = await transaction
      .insertInto('credit')
      .values({
        character_id: character.id,
        person_id: person.id,
        production_id: production.id,
        role: 'main',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto('credit_source')
      .values({ credit_id: credit.id, source_id: source.id })
      .execute();
    return {
      character: character.id,
      credit: credit.id,
      person: person.id,
      production: production.id,
      work: work.id,
    };
  });
}

/**
Every node and relationship in the graph, in a stable order.
*/
async function snapshot(): Promise<unknown[]> {
  const { records } = await graph.executeQuery(
    `match (node)
      optional match (node)-[link]->(target)
      return labels(node) as labels, properties(node) as properties,
        type(link) as link, target.id as target
      order by node.id, link, target`,
  );
  return records.map((record) => record.toObject());
}

beforeEach(async () => {
  await sql`
    truncate table credit_source, credit, source, person_alias, person,
      "character", production, work
  `.execute(database);
  await runJobs();
  await graph.executeQuery('match (node) detach delete node');
  await applySchema(graph);
});

describe('the catalog triggers', () => {
  it('queue no job for a write that rolls back', async () => {
    const jobs = sql<{
      count: number;
    }>`select count(*)::int as count from graphile_worker.jobs`;
    const { rows: before } = await jobs.execute(database);
    const transaction = await database.startTransaction().execute();
    await transaction
      .insertInto('person')
      .values({ name: 'Ada Placeholder', name_language: 'en' })
      .execute();
    await transaction.rollback().execute();
    const { rows: after } = await jobs.execute(database);
    expect(after).toStrictEqual(before);
  });
});

describe('the graph worker', () => {
  it('projects a credit with its person, character, production, and work', async () => {
    const ids = await seed();
    await runJobs();
    const { records } = await graph.executeQuery(
      cypher`match (credit:Credit {id: $id})-[:BY]->(person:Person),
          (credit)-[:AS]->(character:Character),
          (credit)-[:IN]->(production:Production)-[:OF]->(work:Work)
        return person.name as person, character.name as character,
          production.name as production, work.title as work,
          credit.role as role`,
      { id: ids.credit },
    );
    expect(records.map((record) => record.toObject())).toStrictEqual([
      {
        character: 'Captain Example',
        person: 'Ada Placeholder',
        production: 'English dub',
        role: 'main',
        work: 'Example Saga',
      },
    ]);
  });

  it('updates a node when its row changes', async () => {
    const { person } = await seed();
    await runJobs();
    await database
      .updateTable('person')
      .set({ name: 'Ada Example' })
      .where('id', '=', person)
      .execute();
    await runJobs();
    const { records } = await graph.executeQuery<EagerResult<{ name: string }>>(
      'match (person:Person {id: $id}) return person.name as name',
      { id: person },
    );
    expect(records.map((record) => record.get('name'))).toStrictEqual([
      'Ada Example',
    ]);
  });

  it('deletes a node when its row is deleted, and leaves the others', async () => {
    const { credit } = await seed();
    await runJobs();
    await database.deleteFrom('credit').where('id', '=', credit).execute();
    await runJobs();
    const { records } = await graph.executeQuery<
      EagerResult<{ label: string }>
    >('match (node) return labels(node)[0] as label order by label');
    expect(records.map((record) => record.get('label'))).toStrictEqual([
      'Character',
      'Person',
      'Production',
      'Work',
    ]);
  });
});

describe('syncEntity', () => {
  it('ends in the same graph when jobs repeat or run out of order', async () => {
    const ids = await seed();
    await runJobs();
    const expected = await snapshot();

    await graph.executeQuery('match (node) detach delete node');
    const jobs: GraphSyncJob[] = [
      { entity: 'credit', id: ids.credit },
      { entity: 'production', id: ids.production },
      { entity: 'credit', id: ids.credit },
      { entity: 'work', id: ids.work },
      { entity: 'character', id: ids.character },
      { entity: 'person', id: ids.person },
      { entity: 'work', id: ids.work },
    ];
    for (const job of jobs) {
      await syncEntity(database, graph, job);
    }
    expect(await snapshot()).toStrictEqual(expected);
  });
});
