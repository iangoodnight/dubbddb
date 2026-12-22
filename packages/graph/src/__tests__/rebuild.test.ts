import { createDatabase, inOrder } from '@dubbddb/db';
import * as fc from 'fast-check';
import { sql } from 'kysely';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';

import { createGraph } from '../driver.ts';
import { rebuildGraph } from '../rebuild.ts';
import { reset, runJobs, snapshot } from '../testing/support.ts';

const databaseUrl = inject('databaseUrl');
const database = createDatabase(databaseUrl);
const graph = createGraph(inject('graphConnection'));
const context = { database, databaseUrl, graph };

beforeEach(async () => {
  await reset(context);
});

afterAll(async () => {
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * One step of a run: an edit to the catalog, or a pass of the graph worker.
 * Numbers pick an existing row by position, wrapping around, so any generated
 * sequence can be applied; an edit with nothing to act on, or one the schema
 * would refuse, is skipped.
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
 * Any step. Credit edits and worker passes come up most often, so most runs
 * add, move, and delete credits, and the worker sees both single edits and
 * several queued at once.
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
 * Where every run starts, so its steps have rows to act on: a work with an
 * original and a dub, two people, two characters, and a credit.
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
 * The rows a run has created so far. Each step returns the catalog that follows
 * it.
 */
interface Catalog {
  readonly characters: readonly string[];
  readonly credits: readonly CreditRow[];
  /** A fresh name, so every name in a run is distinct. */
  readonly name: (kind: string) => string;
  readonly people: readonly string[];
  readonly productions: readonly string[];
  readonly source: string;
  readonly works: readonly {
    readonly hasOriginal: boolean;
    readonly id: string;
  }[];
}

interface CreditRow {
  readonly character: string;
  readonly id: string;
  readonly person: string;
  readonly production: string;
}

/** One kind of step, with the fields it carries. */
type StepOf<Kind extends Step['kind']> = Extract<Step, { readonly kind: Kind }>;

async function addCharacter(catalog: Catalog): Promise<Catalog> {
  const { id } = await database
    .insertInto('character')
    .values({ name: catalog.name('Character'), nameLanguage: 'en' })
    .returning('id')
    .executeTakeFirstOrThrow();
  return { ...catalog, characters: [...catalog.characters, id] };
}

async function addCredit(
  catalog: Catalog,
  step: StepOf<'addCredit'>,
): Promise<Catalog> {
  const person = pick(catalog.people, step.person);
  const character = pick(catalog.characters, step.character);
  const production = pick(catalog.productions, step.production);
  if (
    person === undefined ||
    character === undefined ||
    production === undefined ||
    hasCredit(catalog, { character, person, production })
  ) {
    return catalog;
  }
  const id = await database.transaction().execute(async (transaction) => {
    const credit = await transaction
      .insertInto('credit')
      .values({
        characterId: character,
        personId: person,
        productionId: production,
        role: step.role,
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await transaction
      .insertInto('creditSource')
      .values({ creditId: credit.id, sourceId: catalog.source })
      .execute();
    return credit.id;
  });
  return {
    ...catalog,
    credits: [...catalog.credits, { character, id, person, production }],
  };
}

async function addPerson(catalog: Catalog): Promise<Catalog> {
  const { id } = await database
    .insertInto('person')
    .values({ name: catalog.name('Person'), nameLanguage: 'en' })
    .returning('id')
    .executeTakeFirstOrThrow();
  return { ...catalog, people: [...catalog.people, id] };
}

async function addProduction(
  catalog: Catalog,
  step: StepOf<'addProduction'>,
): Promise<Catalog> {
  const work = pick(catalog.works, step.work);
  if (work === undefined) {
    return catalog;
  }
  const isOriginal = step.original && !work.hasOriginal;
  const { id } = await database
    .insertInto('production')
    .values({
      isOriginal,
      language: isOriginal ? 'ja' : 'en',
      name: catalog.name('Production'),
      workId: work.id,
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return {
    ...catalog,
    productions: [...catalog.productions, id],
    works: catalog.works.map((each) =>
      each === work
        ? { ...work, hasOriginal: work.hasOriginal || isOriginal }
        : each,
    ),
  };
}

async function addWork(catalog: Catalog): Promise<Catalog> {
  const { id } = await database
    .insertInto('work')
    .values({
      medium: 'anime',
      title: catalog.name('Work'),
      titleLanguage: 'en',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return {
    ...catalog,
    works: [...catalog.works, { hasOriginal: false, id }],
  };
}

/**
 * Applies one step. An edit goes to Postgres, whose triggers queue the sync
 * jobs; a worker pass runs the jobs queued so far.
 */
async function apply(catalog: Catalog, step: Step): Promise<Catalog> {
  switch (step.kind) {
    case 'addCharacter': {
      return await addCharacter(catalog);
    }
    case 'addCredit': {
      return await addCredit(catalog, step);
    }
    case 'addPerson': {
      return await addPerson(catalog);
    }
    case 'addProduction': {
      return await addProduction(catalog, step);
    }
    case 'addWork': {
      return await addWork(catalog);
    }
    case 'deleteCredit': {
      return await deleteCredit(catalog, step);
    }
    case 'moveCredit': {
      return await moveCredit(catalog, step);
    }
    case 'renamePerson': {
      return await renamePerson(catalog, step);
    }
    case 'runWorker': {
      // A worker pass changes the graph, not the catalog.
      await runJobs(context);
      break;
    }
  }
  return catalog;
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

async function deleteCredit(
  catalog: Catalog,
  step: StepOf<'deleteCredit'>,
): Promise<Catalog> {
  const credit = pick(catalog.credits, step.credit);
  if (credit === undefined) {
    return catalog;
  }
  await database.deleteFrom('credit').where('id', '=', credit.id).execute();
  return {
    ...catalog,
    credits: catalog.credits.filter((each) => each !== credit),
  };
}

/**
 * Damages the graph the way a lost job or a hand edit could: drops a node, and
 * adds one that Postgres doesn't have.
 */
async function drift(): Promise<void> {
  await graph.executeQuery(
    'match (node) with node order by node.id limit 1 detach delete node',
  );
  await graph.executeQuery(
    "create (:Person {id: 'stray', name: 'Stray', nameLanguage: 'en'})",
  );
}

function hasCredit(
  catalog: Catalog,
  wanted: Pick<CreditRow, 'character' | 'person' | 'production'>,
): boolean {
  return catalog.credits.some(
    (credit) =>
      credit.person === wanted.person &&
      credit.character === wanted.character &&
      credit.production === wanted.production,
  );
}

async function moveCredit(
  catalog: Catalog,
  step: StepOf<'moveCredit'>,
): Promise<Catalog> {
  const credit = pick(catalog.credits, step.credit);
  const production = pick(catalog.productions, step.production);
  if (
    credit === undefined ||
    production === undefined ||
    hasCredit(catalog, { ...credit, production })
  ) {
    return catalog;
  }
  await database
    .updateTable('credit')
    .set({ productionId: production })
    .where('id', '=', credit.id)
    .execute();
  return {
    ...catalog,
    credits: catalog.credits.map((each) =>
      each === credit ? { ...credit, production } : each,
    ),
  };
}

function pick<T>(rows: readonly T[], index: number): T | undefined {
  return rows.length === 0 ? undefined : rows[index % rows.length];
}

async function renamePerson(
  catalog: Catalog,
  step: StepOf<'renamePerson'>,
): Promise<Catalog> {
  const person = pick(catalog.people, step.person);
  if (person === undefined) {
    return catalog;
  }
  await database
    .updateTable('person')
    .set({ name: catalog.name('Renamed person') })
    .where('id', '=', person)
    .execute();
  return catalog;
}

describe('rebuildGraph', () => {
  it(
    'builds what the sync jobs build, even from a drifted graph',
    // Shrinking a failure reruns the property many times.
    { timeout: 300_000 },
    async () => {
      await fc.assert(
        fc.property(
          fc.array(anyStep, { maxLength: 24, size: 'medium' }),
          fc.integer({ max: 4, min: 1 }),
          async (steps, batchSize) => {
            await reset(context);
            const { id: source } = await database
              .insertInto('source')
              .values({ title: 'Generated end credits' })
              .returning('id')
              .executeTakeFirstOrThrow();
            let catalog = createCatalog(source);
            await inOrder([...seed, ...steps], async (step) => {
              catalog = await apply(catalog, step);
            });
            await runJobs(context);
            const synced = await snapshot(graph);
            await drift();
            const counts = await rebuildGraph(database, graph, batchSize);
            await expect(snapshot(graph)).resolves.toStrictEqual(synced);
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
      .values({ medium: 'game', title: 'Queued Work', titleLanguage: 'en' })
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
