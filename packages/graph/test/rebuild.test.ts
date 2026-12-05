import { createDatabase } from '@dubbddb/db';
import fc from 'fast-check';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { createGraph } from '../src/driver.ts';
import { rebuildGraph } from '../src/rebuild.ts';
import { reset, runJobs, snapshot } from './support.ts';

const databaseUrl = inject('databaseUrl');
const database = createDatabase(databaseUrl);
const graph = createGraph(inject('graphConnection'));
const context = { database, databaseUrl, graph };

afterAll(async () => {
  await Promise.all([database.destroy(), graph.close()]);
});

beforeEach(async () => {
  await reset(context);
});

/**
One step of a run: an edit to the catalog, or a pass of the graph worker.
Numbers pick an existing row by position, wrapping around, so any generated
sequence can be applied; an edit with nothing to act on, or one the schema
would refuse, is skipped.
*/
type Step =
  | {
      readonly character: number;
      readonly kind: 'addCredit';
      readonly person: number;
      readonly production: number;
      readonly role: 'background' | 'main' | 'supporting';
    }
  | { readonly credit: number; readonly kind: 'deleteCredit' }
  | {
      readonly credit: number;
      readonly kind: 'moveCredit';
      readonly production: number;
    }
  | { readonly kind: 'addCharacter' }
  | { readonly kind: 'addPerson' }
  | {
      readonly kind: 'addProduction';
      readonly original: boolean;
      readonly work: number;
    }
  | { readonly kind: 'addWork' }
  | { readonly kind: 'renamePerson'; readonly person: number }
  | { readonly kind: 'runWorker' };

/**
Any step. Credit edits and worker passes come up most often, so most runs add,
move, and delete credits, and the worker sees both single edits and several
queued at once.
*/
const anyStep: fc.Arbitrary<Step> = fc.oneof(
  fc.constant({ kind: 'addWork' } as const),
  fc.record({
    kind: fc.constant('addProduction' as const),
    original: fc.boolean(),
    work: fc.nat(),
  }),
  fc.constant({ kind: 'addPerson' } as const),
  fc.constant({ kind: 'addCharacter' } as const),
  {
    arbitrary: fc.record({
      character: fc.nat(),
      kind: fc.constant('addCredit' as const),
      person: fc.nat(),
      production: fc.nat(),
      role: fc.constantFrom('background', 'main', 'supporting'),
    }),
    weight: 3,
  },
  fc.record({ kind: fc.constant('renamePerson' as const), person: fc.nat() }),
  {
    arbitrary: fc.record({
      credit: fc.nat(),
      kind: fc.constant('deleteCredit' as const),
    }),
    weight: 2,
  },
  {
    arbitrary: fc.record({
      credit: fc.nat(),
      kind: fc.constant('moveCredit' as const),
      production: fc.nat(),
    }),
    weight: 2,
  },
  { arbitrary: fc.constant({ kind: 'runWorker' } as const), weight: 3 },
);

/**
Where every run starts, so its steps have rows to act on: a work with an
original and a dub, two people, two characters, and a credit.
*/
const seed: readonly Step[] = [
  { kind: 'addWork' },
  { kind: 'addProduction', original: true, work: 0 },
  { kind: 'addProduction', original: false, work: 0 },
  { kind: 'addPerson' },
  { kind: 'addPerson' },
  { kind: 'addCharacter' },
  { kind: 'addCharacter' },
  { character: 0, kind: 'addCredit', person: 0, production: 1, role: 'main' },
];

/**
The rows a run has created so far.
*/
interface Catalog {
  readonly characters: string[];
  readonly credits: CreditRow[];
  /**
  A fresh name, so every name in a run is distinct.
  */
  readonly name: (kind: string) => string;
  readonly people: string[];
  readonly productions: string[];
  readonly source: string;
  readonly works: { hasOriginal: boolean; readonly id: string }[];
}

interface CreditRow {
  readonly character: string;
  readonly id: string;
  person: string;
  production: string;
}

/**
Applies one step. An edit goes to Postgres, whose triggers queue the sync jobs;
a worker pass runs the jobs queued so far.
*/
async function apply(catalog: Catalog, step: Step): Promise<void> {
  switch (step.kind) {
    case 'addCharacter': {
      const { id } = await database
        .insertInto('character')
        .values({ name: catalog.name('Character'), name_language: 'en' })
        .returning('id')
        .executeTakeFirstOrThrow();
      catalog.characters.push(id);
      return;
    }
    case 'addCredit': {
      const person = pick(catalog.people, step.person);
      const character = pick(catalog.characters, step.character);
      const production = pick(catalog.productions, step.production);
      if (
        person === undefined ||
        character === undefined ||
        production === undefined ||
        hasCredit(catalog, person, character, production)
      ) {
        return;
      }
      const id = await database.transaction().execute(async (transaction) => {
        const credit = await transaction
          .insertInto('credit')
          .values({
            character_id: character,
            person_id: person,
            production_id: production,
            role: step.role,
          })
          .returning('id')
          .executeTakeFirstOrThrow();
        await transaction
          .insertInto('credit_source')
          .values({ credit_id: credit.id, source_id: catalog.source })
          .execute();
        return credit.id;
      });
      catalog.credits.push({ character, id, person, production });
      return;
    }
    case 'addPerson': {
      const { id } = await database
        .insertInto('person')
        .values({ name: catalog.name('Person'), name_language: 'en' })
        .returning('id')
        .executeTakeFirstOrThrow();
      catalog.people.push(id);
      return;
    }
    case 'addProduction': {
      const work = pick(catalog.works, step.work);
      if (work === undefined) {
        return;
      }
      const isOriginal = step.original && !work.hasOriginal;
      const { id } = await database
        .insertInto('production')
        .values({
          is_original: isOriginal,
          language: isOriginal ? 'ja' : 'en',
          name: catalog.name('Production'),
          work_id: work.id,
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      work.hasOriginal ||= isOriginal;
      catalog.productions.push(id);
      return;
    }
    case 'addWork': {
      const { id } = await database
        .insertInto('work')
        .values({
          medium: 'anime',
          title: catalog.name('Work'),
          title_language: 'en',
        })
        .returning('id')
        .executeTakeFirstOrThrow();
      catalog.works.push({ hasOriginal: false, id });
      return;
    }
    case 'deleteCredit': {
      const credit = pick(catalog.credits, step.credit);
      if (credit === undefined) {
        return;
      }
      await database.deleteFrom('credit').where('id', '=', credit.id).execute();
      catalog.credits.splice(catalog.credits.indexOf(credit), 1);
      return;
    }
    case 'moveCredit': {
      const credit = pick(catalog.credits, step.credit);
      const production = pick(catalog.productions, step.production);
      if (
        credit === undefined ||
        production === undefined ||
        hasCredit(catalog, credit.person, credit.character, production)
      ) {
        return;
      }
      await database
        .updateTable('credit')
        .set({ production_id: production })
        .where('id', '=', credit.id)
        .execute();
      credit.production = production;
      return;
    }
    case 'renamePerson': {
      const person = pick(catalog.people, step.person);
      if (person === undefined) {
        return;
      }
      await database
        .updateTable('person')
        .set({ name: catalog.name('Renamed person') })
        .where('id', '=', person)
        .execute();
      return;
    }
    case 'runWorker': {
      await runJobs(context);
      return;
    }
  }
}

function createCatalog(source: string): Catalog {
  let names = 0;
  return {
    characters: [],
    credits: [],
    name: (kind) => {
      names += 1;
      return `${kind} ${String(names)}`;
    },
    people: [],
    productions: [],
    source,
    works: [],
  };
}

/**
Damages the graph the way a lost job or a hand edit could: drops a node, and
adds one that Postgres doesn't have.
*/
async function drift(): Promise<void> {
  await graph.executeQuery(
    'match (node) with node order by node.id limit 1 detach delete node',
  );
  await graph.executeQuery(
    "create (:Person {id: 'stray', name: 'Stray', name_language: 'en'})",
  );
}

function hasCredit(
  catalog: Catalog,
  person: string,
  character: string,
  production: string,
): boolean {
  return catalog.credits.some(
    (credit) =>
      credit.person === person &&
      credit.character === character &&
      credit.production === production,
  );
}

function pick<T>(rows: readonly T[], index: number): T | undefined {
  return rows.length === 0 ? undefined : rows[index % rows.length];
}

describe('rebuildGraph', () => {
  it(
    'builds what the sync jobs build, even from a drifted graph',
    // Shrinking a failure reruns the property many times.
    { timeout: 300_000 },
    async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(anyStep, { maxLength: 24, size: 'medium' }),
          fc.integer({ max: 4, min: 1 }),
          async (steps, batchSize) => {
            await reset(context);
            const { id: source } = await database
              .insertInto('source')
              .values({ title: 'Generated end credits' })
              .returning('id')
              .executeTakeFirstOrThrow();
            const catalog = createCatalog(source);
            for (const step of [...seed, ...steps]) {
              await apply(catalog, step);
            }
            await runJobs(context);
            const synced = await snapshot(graph);
            await drift();
            const counts = await rebuildGraph(database, graph, batchSize);
            expect(await snapshot(graph)).toStrictEqual(synced);
            expect(counts).toStrictEqual({
              character: catalog.characters.length,
              credit: catalog.credits.length,
              person: catalog.people.length,
              production: catalog.productions.length,
              work: catalog.works.length,
            });
          },
        ),
        { numRuns: 20 },
      );
    },
  );

  it('runs as a job in the graph queue', async () => {
    await database
      .insertInto('work')
      .values({ medium: 'game', title: 'Queued Work', title_language: 'en' })
      .execute();
    await runJobs(context);
    await graph.executeQuery('match (node) detach delete node');
    await sql`
      select graphile_worker.add_job(
        'rebuild_graph',
        queue_name => 'graph',
        job_key => 'rebuild_graph'
      )
    `.execute(database);
    await runJobs(context);
    const { records } = await graph.executeQuery(
      'match (work:Work) return work.title as title',
    );
    expect(records.map((record) => record.toObject())).toStrictEqual([
      { title: 'Queued Work' },
    ]);
  });
});
