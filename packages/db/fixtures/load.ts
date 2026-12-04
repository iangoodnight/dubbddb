import type { Kysely } from 'kysely';

import type { Database } from '../src/database.ts';
import type { CreditRole, PersonAliasKind, WorkMedium } from '../src/schema.ts';

export interface FixtureCharacter {
  readonly key: string;
  readonly name: string;
  readonly name_language: string;
}

/**
How many rows of each kind `loadFixtures` inserted.
*/
export interface FixtureCounts {
  characters: number;
  credits: number;
  people: number;
  productions: number;
  sources: number;
  works: number;
}

export interface FixtureCredit {
  readonly character: string;
  readonly credited_as?: string;
  readonly person: string;
  readonly production: string;
  readonly role: CreditRole;
  readonly sources: readonly {
    readonly detail?: string;
    readonly source: string;
  }[];
}

export interface FixturePerson {
  readonly aliases?: readonly {
    readonly kind: PersonAliasKind;
    readonly language: string;
    readonly name: string;
  }[];
  readonly key: string;
  readonly name: string;
  readonly name_language: string;
}

/**
A catalog to load, in which rows refer to one another by keys that exist only
in the fixtures.
*/
export interface Fixtures {
  readonly characters: readonly FixtureCharacter[];
  readonly credits: readonly FixtureCredit[];
  readonly people: readonly FixturePerson[];
  readonly sources: readonly FixtureSource[];
  readonly works: readonly FixtureWork[];
}

export interface FixtureSource {
  readonly key: string;
  readonly title: string;
  readonly url?: string;
}

export interface FixtureWork {
  readonly key: string;
  readonly medium: WorkMedium;
  readonly productions: readonly {
    readonly is_original?: boolean;
    readonly key: string;
    readonly language: string;
    readonly name: string;
  }[];
  readonly title: string;
  readonly title_language: string;
}

/**
Maps fixture keys to the ids of the rows inserted for them.
*/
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
Inserts `fixtures`. Run it inside a transaction: the commit is when Postgres
checks that every credit cites a source.
*/
export async function loadFixtures(
  database: Kysely<Database>,
  fixtures: Fixtures,
): Promise<FixtureCounts> {
  const works = new KeyMap('work');
  const productions = new KeyMap('production');
  for (const { key, productions: versions, ...work } of fixtures.works) {
    const { id } = await database
      .insertInto('work')
      .values(work)
      .returning('id')
      .executeTakeFirstOrThrow();
    works.set(key, id);
    for (const { key: production, ...version } of versions) {
      const row = await database
        .insertInto('production')
        .values({ ...version, work_id: id })
        .returning('id')
        .executeTakeFirstOrThrow();
      productions.set(production, row.id);
    }
  }

  const people = new KeyMap('person');
  for (const { aliases = [], key, ...person } of fixtures.people) {
    const { id } = await database
      .insertInto('person')
      .values(person)
      .returning('id')
      .executeTakeFirstOrThrow();
    people.set(key, id);
    if (aliases.length > 0) {
      await database
        .insertInto('person_alias')
        .values(aliases.map((alias) => ({ ...alias, person_id: id })))
        .execute();
    }
  }

  const characters = new KeyMap('character');
  for (const { key, ...character } of fixtures.characters) {
    const { id } = await database
      .insertInto('character')
      .values(character)
      .returning('id')
      .executeTakeFirstOrThrow();
    characters.set(key, id);
  }

  const sources = new KeyMap('source');
  for (const { key, ...source } of fixtures.sources) {
    const { id } = await database
      .insertInto('source')
      .values(source)
      .returning('id')
      .executeTakeFirstOrThrow();
    sources.set(key, id);
  }

  for (const { sources: citations, ...credit } of fixtures.credits) {
    const { id } = await database
      .insertInto('credit')
      .values({
        character_id: characters.get(credit.character),
        person_id: people.get(credit.person),
        production_id: productions.get(credit.production),
        role: credit.role,
        ...(credit.credited_as !== undefined && {
          credited_as: credit.credited_as,
        }),
      })
      .returning('id')
      .executeTakeFirstOrThrow();
    await database
      .insertInto('credit_source')
      .values(
        citations.map(({ source, ...citation }) => ({
          ...citation,
          credit_id: id,
          source_id: sources.get(source),
        })),
      )
      .execute();
  }

  return {
    characters: fixtures.characters.length,
    credits: fixtures.credits.length,
    people: fixtures.people.length,
    productions: fixtures.works.flatMap((work) => work.productions).length,
    sources: fixtures.sources.length,
    works: fixtures.works.length,
  };
}
