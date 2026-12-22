import type {
  Neighborhood,
  NeighborhoodEdge,
  NeighborhoodNode,
  NodeAttributes,
} from '@dubbddb/contracts';
import type { Database } from '@dubbddb/db';
import { createDatabase } from '@dubbddb/db';
import type { Kysely } from 'kysely';
import { randomUUID } from 'node:crypto';
import {
  afterAll,
  beforeEach,
  describe,
  expect,
  expectTypeOf,
  inject,
  it,
} from 'vitest';

import { createGraph } from '../driver.ts';
import { readNeighborhood } from '../neighborhood.ts';
import { syncEntity } from '../sync.ts';
import { reset, runJobs } from '../testing/support.ts';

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

const options = {
  allowSelfLoops: false,
  multi: false,
  type: 'directed',
} as const;

async function addCharacter(
  catalog: Kysely<Database>,
  name: string,
  nameLanguage: string,
): Promise<string> {
  const { id } = await catalog
    .insertInto('character')
    .values({ name, nameLanguage })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

/**
 * Inserts into `catalog` a credit for a main role, citing `sourceId`, as every
 * credit must.
 */
async function addCredit(
  catalog: Kysely<Database>,
  sourceId: string,
  credit: {
    readonly characterId: string;
    readonly creditedAs?: string;
    readonly personId: string;
    readonly productionId: string;
  },
): Promise<string> {
  const { id } = await catalog
    .insertInto('credit')
    .values({ ...credit, role: 'main' })
    .returning('id')
    .executeTakeFirstOrThrow();
  await catalog
    .insertInto('creditSource')
    .values({ creditId: id, sourceId })
    .execute();
  return id;
}

async function addPerson(
  catalog: Kysely<Database>,
  name: string,
  nameLanguage: string,
): Promise<string> {
  const { id } = await catalog
    .insertInto('person')
    .values({ name, nameLanguage })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

async function addProduction(
  catalog: Kysely<Database>,
  workId: string,
  { isOriginal = false, language = 'en', name = 'English dub' } = {},
): Promise<string> {
  const { id } = await catalog
    .insertInto('production')
    .values({ isOriginal, language, name, workId })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

async function addSource(catalog: Kysely<Database>): Promise<string> {
  const { id } = await catalog
    .insertInto('source')
    .values({ title: 'Starfall Academy, end credits' })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

/**
 * Orders by key, one UTF-16 code unit at a time, which is the order the API
 * promises.
 */
function byKey(
  left: { readonly key: string },
  right: { readonly key: string },
): number {
  if (left.key === right.key) {
    return 0;
  }
  return left.key < right.key ? -1 : 1;
}

/** The edges of a credit: as whom, by whom, and in which production. */
function creditEdges(
  credit: string,
  {
    character,
    person,
    production,
  }: {
    readonly character: string;
    readonly person: string;
    readonly production: string;
  },
): NeighborhoodEdge[] {
  return [
    edge(credit, 'as', character),
    edge(credit, 'by', person),
    edge(credit, 'in', production),
  ];
}

function edge(
  source: string,
  kind: NeighborhoodEdge['attributes']['kind'],
  target: string,
): NeighborhoodEdge {
  return { attributes: { kind }, key: `${source}:${kind}`, source, target };
}

function inKeyOrder<Item extends { readonly key: string }>(
  items: readonly Item[],
): Item[] {
  return items.toSorted(byKey);
}

function node(key: string, attributes: NodeAttributes): NeighborhoodNode {
  return { attributes, key };
}

/**
 * A fictional series with two English dubs. Kaname, Wren, and Rowan each voice
 * Kaito, in the original and in each dub, and Rowan's credit gives another
 * name. Juniper voices Mira in the same dub as Wren, so she shares his
 * production but not his neighborhood.
 */
async function seed() {
  return await database.transaction().execute(async (transaction) => {
    const { id: work } = await transaction
      .insertInto('work')
      .values({
        medium: 'anime',
        title: 'Starfall Academy',
        titleLanguage: 'en',
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    const original = await addProduction(transaction, work, {
      isOriginal: true,
      language: 'ja',
      name: 'Japanese original',
    });
    const brightline = await addProduction(transaction, work, {
      name: 'Brightline English dub',
    });
    const northwind = await addProduction(transaction, work, {
      name: 'Northwind English dub',
    });
    const kaname = await addPerson(transaction, 'Kaname Tsukimiya', 'ja-Latn');
    const wren = await addPerson(transaction, 'Wren Calloway', 'en');
    const rowan = await addPerson(transaction, 'Rowan Thistlewood', 'en');
    const juniper = await addPerson(transaction, 'Juniper Ashgrove', 'en');
    const kaito = await addCharacter(transaction, 'Kaito Arashi', 'ja-Latn');
    const mira = await addCharacter(transaction, 'Mira Solenne', 'en');
    const source = await addSource(transaction);
    const credit = async (
      personId: string,
      characterId: string,
      productionId: string,
    ): Promise<string> =>
      await addCredit(transaction, source, {
        characterId,
        personId,
        productionId,
      });
    return {
      brightline,
      juniper,
      juniperAsMira: await credit(juniper, mira, brightline),
      kaito,
      kaname,
      kanameAsKaito: await credit(kaname, kaito, original),
      mira,
      northwind,
      original,
      rowan,
      rowanAsKaito: await addCredit(transaction, source, {
        characterId: kaito,
        creditedAs: 'R. Thistlewood',
        personId: rowan,
        productionId: northwind,
      }),
      work,
      wren,
      wrenAsKaito: await credit(wren, kaito, brightline),
    };
  });
}

describe('readNeighborhood', () => {
  it('reads the characters a person voiced, and every credit for them', async () => {
    const ids = await seed();
    await runJobs(context);
    const expected: Neighborhood = {
      attributes: {},
      edges: inKeyOrder([
        ...creditEdges(ids.kanameAsKaito, {
          character: ids.kaito,
          person: ids.kaname,
          production: ids.original,
        }),
        ...creditEdges(ids.wrenAsKaito, {
          character: ids.kaito,
          person: ids.wren,
          production: ids.brightline,
        }),
        ...creditEdges(ids.rowanAsKaito, {
          character: ids.kaito,
          person: ids.rowan,
          production: ids.northwind,
        }),
        edge(ids.original, 'of', ids.work),
        edge(ids.brightline, 'of', ids.work),
        edge(ids.northwind, 'of', ids.work),
      ]),
      nodes: inKeyOrder([
        node(ids.kaname, {
          kind: 'person',
          name: 'Kaname Tsukimiya',
          nameLanguage: 'ja-Latn',
        }),
        node(ids.wren, {
          kind: 'person',
          name: 'Wren Calloway',
          nameLanguage: 'en',
        }),
        node(ids.rowan, {
          kind: 'person',
          name: 'Rowan Thistlewood',
          nameLanguage: 'en',
        }),
        node(ids.kaito, {
          kind: 'character',
          name: 'Kaito Arashi',
          nameLanguage: 'ja-Latn',
        }),
        node(ids.kanameAsKaito, { kind: 'credit', role: 'main' }),
        node(ids.wrenAsKaito, { kind: 'credit', role: 'main' }),
        node(ids.rowanAsKaito, {
          creditedAs: 'R. Thistlewood',
          kind: 'credit',
          role: 'main',
        }),
        node(ids.original, {
          isOriginal: true,
          kind: 'production',
          language: 'ja',
          name: 'Japanese original',
        }),
        node(ids.brightline, {
          isOriginal: false,
          kind: 'production',
          language: 'en',
          name: 'Brightline English dub',
        }),
        node(ids.northwind, {
          isOriginal: false,
          kind: 'production',
          language: 'en',
          name: 'Northwind English dub',
        }),
        node(ids.work, {
          kind: 'work',
          medium: 'anime',
          title: 'Starfall Academy',
          titleLanguage: 'en',
        }),
      ]),
      options,
    };
    await expect(readNeighborhood(graph, ids.wren)).resolves.toStrictEqual(
      expected,
    );
  });

  it('shows a credit only once every node it names has synced', async () => {
    const ids = await seed();
    await runJobs(context);
    const before = await readNeighborhood(graph, ids.wren);
    // Ellis voices Kaito in another dub. Only the credit's job runs, so Ellis
    // and the dub are nodes with nothing but the ids the credit's links gave
    // them.
    const { ellis, ellisAsKaito } = await database
      .transaction()
      .execute(async (transaction) => {
        const person = await addPerson(transaction, 'Ellis Marchbank', 'en');
        const production = await addProduction(transaction, ids.work, {
          name: 'Harborlight English dub',
        });
        const credit = await addCredit(
          transaction,
          await addSource(transaction),
          {
            characterId: ids.kaito,
            personId: person,
            productionId: production,
          },
        );
        return { ellis: person, ellisAsKaito: credit };
      });
    await syncEntity(database, graph, { entity: 'credit', id: ellisAsKaito });
    await expect(readNeighborhood(graph, ids.wren)).resolves.toStrictEqual(
      before,
    );
    await expect(readNeighborhood(graph, ellis)).resolves.toBeUndefined();
    await runJobs(context);
    const after = await readNeighborhood(graph, ids.wren);
    expect(after?.nodes.map(({ key }) => key)).toContain(ellis);
    expect(after?.edges.map(({ key }) => key)).toContain(`${ellisAsKaito}:by`);
  });

  it('reads only the person when they have no credits', async () => {
    const yuzuha = await addPerson(database, 'Yuzuha Mizuchi', 'ja-Latn');
    await runJobs(context);
    await expect(readNeighborhood(graph, yuzuha)).resolves.toStrictEqual({
      attributes: {},
      edges: [],
      nodes: [
        node(yuzuha, {
          kind: 'person',
          name: 'Yuzuha Mizuchi',
          nameLanguage: 'ja-Latn',
        }),
      ],
      options,
    });
  });

  it("reads nothing for a person the graph doesn't have", async () => {
    await expect(
      readNeighborhood(graph, randomUUID()),
    ).resolves.toBeUndefined();
  });

  it('names roles and media as the catalog does', () => {
    expectTypeOf<
      Extract<NodeAttributes, { kind: 'credit' }>['role']
    >().toEqualTypeOf<Database['credit']['role']>();
    expectTypeOf<
      Extract<NodeAttributes, { kind: 'work' }>['medium']
    >().toEqualTypeOf<Database['work']['medium']>();
  });
});
