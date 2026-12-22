import type { Kysely } from 'kysely';

import type { Database } from '../src/database.ts';
import { inOrder } from '../src/in-order.ts';
import type { CreditRole, PersonAliasKind, WorkMedium } from '../src/schema.ts';

/** How many rows of each kind `loadFixtures` inserted. */
export interface FixtureCounts {
  readonly characters: number;
  readonly credits: number;
  readonly people: number;
  readonly productions: number;
  readonly sources: number;
  readonly works: number;
}

/**
 * A catalog to load, in which rows refer to one another by keys that exist only
 * in the fixtures.
 */
export interface Fixtures {
  readonly characters: readonly FixtureCharacter[];
  readonly credits: readonly FixtureCredit[];
  readonly people: readonly FixturePerson[];
  readonly sources: readonly FixtureSource[];
  readonly works: readonly FixtureWork[];
}

interface FixtureCharacter {
  readonly key: string;
  readonly name: string;
  readonly nameLanguage: string;
}

interface FixtureCredit {
  readonly character: string;
  readonly creditedAs?: string;
  readonly person: string;
  readonly production: string;
  readonly role: CreditRole;
  readonly sources: readonly {
    readonly detail?: string;
    readonly source: string;
  }[];
}

interface FixturePerson {
  readonly aliases?: readonly {
    readonly kind: PersonAliasKind;
    readonly language: string;
    readonly name: string;
  }[];
  readonly key: string;
  readonly name: string;
  readonly nameLanguage: string;
}

interface FixtureSource {
  readonly key: string;
  readonly title: string;
  readonly url?: string;
}

interface FixtureWork {
  readonly key: string;
  readonly medium: WorkMedium;
  readonly productions: readonly {
    readonly isOriginal?: boolean;
    readonly key: string;
    readonly language: string;
    readonly name: string;
  }[];
  readonly title: string;
  readonly titleLanguage: string;
}

/** Maps fixture keys to the ids of the rows inserted for them. */
class KeyMap {
  readonly #ids = new Map<string, string>();
  readonly #kind: string;

  constructor(kind: string) {
    this.#kind = kind;
  }

  get(key: string): string {
    const id = this.#ids.get(key);
    if (id === undefined) {
      throw new Error(
        `The fixtures refer to an unknown ${this.#kind}: ${key}.`,
      );
    }
    return id;
  }

  set(key: string, id: string): void {
    if (this.#ids.has(key)) {
      throw new Error(`The fixtures define the ${this.#kind} ${key} twice.`);
    }
    this.#ids.set(key, id);
  }
}

/**
 * Inserts `fixtures` one statement at a time, in the order they list them, so
 * that the rows' time-ordered ids sort the same way. Run it inside a
 * transaction: the commit is when Postgres checks that every credit cites a
 * source.
 */
export async function loadFixtures(
  database: Kysely<Database>,
  fixtures: Fixtures,
): Promise<FixtureCounts> {
  const works = new KeyMap('work');
  const productions = new KeyMap('production');
  await inOrder(
    fixtures.works,
    async ({ key, productions: versions, ...work }) => {
      const { id } = await database
        .insertInto('work')
        .values(work)
        .returning('id')
        .executeTakeFirstOrThrow();
      works.set(key, id);
      await inOrder(versions, async ({ key: production, ...version }) => {
        const row = await database
          .insertInto('production')
          .values({ ...version, workId: id })
          .returning('id')
          .executeTakeFirstOrThrow();
        productions.set(production, row.id);
      });
    },
  );

  const people = new KeyMap('person');
  await inOrder(fixtures.people, async ({ aliases = [], key, ...person }) => {
    const { id } = await database
      .insertInto('person')
      .values(person)
      .returning('id')
      .executeTakeFirstOrThrow();
    people.set(key, id);
    if (aliases.length > 0) {
      await database
        .insertInto('personAlias')
        .values(aliases.map((alias) => ({ ...alias, personId: id })))
        .execute();
    }
  });

  const characters = new KeyMap('character');
  await inOrder(fixtures.characters, async ({ key, ...character }) => {
    const { id } = await database
      .insertInto('character')
      .values(character)
      .returning('id')
      .executeTakeFirstOrThrow();
    characters.set(key, id);
  });

  const sources = new KeyMap('source');
  await inOrder(fixtures.sources, async ({ key, ...source }) => {
    const { id } = await database
      .insertInto('source')
      .values(source)
      .returning('id')
      .executeTakeFirstOrThrow();
    sources.set(key, id);
  });

  await inOrder(fixtures.credits, async ({ sources: citations, ...credit }) => {
    const { id } = await database
      .insertInto('credit')
      .values({
        characterId: characters.get(credit.character),
        personId: people.get(credit.person),
        productionId: productions.get(credit.production),
        role: credit.role,
        ...(credit.creditedAs !== undefined && {
          creditedAs: credit.creditedAs,
        }),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await database
      .insertInto('creditSource')
      .values(
        citations.map(({ source, ...citation }) => ({
          ...citation,
          creditId: id,
          sourceId: sources.get(source),
        })),
      )
      .execute();
  });

  return {
    characters: fixtures.characters.length,
    credits: fixtures.credits.length,
    people: fixtures.people.length,
    productions: fixtures.works.flatMap((work) => work.productions).length,
    sources: fixtures.sources.length,
    works: fixtures.works.length,
  };
}
