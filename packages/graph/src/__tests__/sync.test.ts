import { createDatabase, inOrder } from '@dubbddb/db';
import { sql } from 'kysely';
import type { EagerResult } from 'neo4j-driver';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { cypher } from '../cypher.ts';
import { createGraph } from '../driver.ts';
import type { GraphSyncJob } from '../sync.ts';
import { syncEntity } from '../sync.ts';
import { reset, runJobs, snapshot } from '../testing/support.ts';

const databaseUrl = inject('databaseUrl');
const database = createDatabase(databaseUrl);
const graph = createGraph(inject('graphConnection'));
const context = { database, databaseUrl, graph };

afterAll(async () => {
  await Promise.all([database.destroy(), graph.close()]);
});

/** Inserts one fictional credit with everything it references, and commits. */
async function seed() {
  return await database.transaction().execute(async (transaction) => {
    const work = await transaction
      .insertInto('work')
      .values({ medium: 'anime', title: 'Example Saga', titleLanguage: 'en' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const production = await transaction
      .insertInto('production')
      .values({ language: 'en', name: 'English dub', workId: work.id })
      .returning('id')
      .executeTakeFirstOrThrow();
    const person = await transaction
      .insertInto('person')
      .values({ name: 'Ada Placeholder', nameLanguage: 'en' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const character = await transaction
      .insertInto('character')
      .values({ name: 'Captain Example', nameLanguage: 'en' })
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
        characterId: character.id,
        personId: person.id,
        productionId: production.id,
        role: 'main',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto('creditSource')
      .values({ creditId: credit.id, sourceId: source.id })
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

beforeEach(async () => {
  await reset(context);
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
      .values({ name: 'Ada Placeholder', nameLanguage: 'en' })
      .execute();
    await transaction.rollback().execute();
    const { rows: after } = await jobs.execute(database);
    expect(after).toStrictEqual(before);
  });
});

describe('the graph worker', () => {
  it('projects a credit with its person, character, production, and work', async () => {
    const ids = await seed();
    await runJobs(context);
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
    await runJobs(context);
    await database
      .updateTable('person')
      .set({ name: 'Ada Example' })
      .where('id', '=', person)
      .execute();
    await runJobs(context);
    const { records } = await graph.executeQuery<EagerResult<{ name: string }>>(
      'match (person:Person {id: $id}) return person.name as name',
      { id: person },
    );
    expect(records.map((record) => record.get('name'))).toStrictEqual([
      'Ada Example',
    ]);
  });

  it('drops a property when its column is cleared', async () => {
    const { credit } = await seed();
    await runJobs(context);
    const unnamed = await snapshot(graph);
    await database
      .updateTable('credit')
      .set({ creditedAs: 'A. Placeholder' })
      .where('id', '=', credit)
      .execute();
    await runJobs(context);
    await expect(snapshot(graph)).resolves.not.toStrictEqual(unnamed);
    await sql`
      update credit set credited_as = null where id = ${credit}
    `.execute(database);
    await runJobs(context);
    await expect(snapshot(graph)).resolves.toStrictEqual(unnamed);
  });

  it('deletes a node when its row is deleted, and leaves the others', async () => {
    const { credit } = await seed();
    await runJobs(context);
    await database.deleteFrom('credit').where('id', '=', credit).execute();
    await runJobs(context);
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
    await runJobs(context);
    const expected = await snapshot(graph);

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
    await inOrder(jobs, async (job) => {
      await syncEntity(database, graph, job);
    });
    await expect(snapshot(graph)).resolves.toStrictEqual(expected);
  });
});
