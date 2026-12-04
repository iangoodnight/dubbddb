import { type Kysely, sql } from 'kysely';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { createDatabase, type Database } from '../src/database.ts';

const database = createDatabase(inject('databaseUrl'));

afterAll(async () => {
  await database.destroy();
});

/**
Runs the checks deferred to commit now, and every later one immediately.
*/
async function checkDeferredConstraints(
  transaction: Kysely<Database>,
): Promise<void> {
  await sql`set constraints all immediate`.execute(transaction);
}

/**
Inserts a main-role credit for the seeded person, character, and dub.
*/
async function insertCredit(
  transaction: Kysely<Database>,
  ids: Awaited<ReturnType<typeof seed>>,
): Promise<string> {
  const { id } = await transaction
    .insertInto('credit')
    .values({
      character_id: ids.character,
      person_id: ids.person,
      production_id: ids.production,
      role: 'main',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

/**
Runs `body` in a transaction and rolls it back, so a test leaves no rows.
*/
async function rolledBack(
  body: (transaction: Kysely<Database>) => Promise<void>,
): Promise<void> {
  const transaction = await database.startTransaction().execute();
  try {
    await body(transaction);
  } finally {
    await transaction.rollback().execute();
  }
}

/**
Inserts one fictional work, dub, person, character, and source.
*/
async function seed(transaction: Kysely<Database>) {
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
    .values({ title: 'Example Saga, episode 1, end credits' })
    .returning('id')
    .executeTakeFirstOrThrow();
  return {
    character: character.id,
    person: person.id,
    production: production.id,
    source: source.id,
    work: work.id,
  };
}

describe('credit', () => {
  it('stores a credit that cites a source', async () => {
    await rolledBack(async (transaction) => {
      const ids = await seed(transaction);
      const credit = await insertCredit(transaction, ids);
      await transaction
        .insertInto('credit_source')
        .values({
          credit_id: credit,
          detail: 'Episode 1',
          source_id: ids.source,
        })
        .execute();
      await expect(
        checkDeferredConstraints(transaction),
      ).resolves.toBeUndefined();
    });
  });

  it('rejects a credit that cites no source', async () => {
    await rolledBack(async (transaction) => {
      await insertCredit(transaction, await seed(transaction));
      await expect(checkDeferredConstraints(transaction)).rejects.toThrow(
        /cites no source/,
      );
    });
  });

  it('rejects removing the last source that a credit cites', async () => {
    await rolledBack(async (transaction) => {
      const ids = await seed(transaction);
      const credit = await insertCredit(transaction, ids);
      await transaction
        .insertInto('credit_source')
        .values({ credit_id: credit, source_id: ids.source })
        .execute();
      await checkDeferredConstraints(transaction);
      await expect(
        transaction
          .deleteFrom('credit_source')
          .where('credit_id', '=', credit)
          .execute(),
      ).rejects.toThrow(/would cite no source/);
    });
  });

  it('allows one credit per person, character, and production', async () => {
    await rolledBack(async (transaction) => {
      const ids = await seed(transaction);
      await insertCredit(transaction, ids);
      await expect(insertCredit(transaction, ids)).rejects.toThrow(
        /credit_person_id_character_id_production_id_key/,
      );
    });
  });
});

describe('production', () => {
  it('allows one original production per work', async () => {
    await rolledBack(async (transaction) => {
      const { work } = await seed(transaction);
      const original = {
        is_original: true,
        language: 'ja',
        work_id: work,
      } as const;
      await transaction
        .insertInto('production')
        .values({ ...original, name: 'Japanese original' })
        .execute();
      await expect(
        transaction
          .insertInto('production')
          .values({ ...original, name: 'Another original' })
          .execute(),
      ).rejects.toThrow(/production_one_original_per_work/);
    });
  });
});

describe('names and language tags', () => {
  it.each(['', ' Ada', 'Ada ', 'Ada\nPlaceholder', 'Kōji'])(
    'rejects the name %j',
    async (name) => {
      await rolledBack(async (transaction) => {
        await expect(
          transaction
            .insertInto('person')
            .values({ name, name_language: 'en' })
            .execute(),
        ).rejects.toThrow(/domain label/);
      });
    },
  );

  it('accepts names in other scripts', async () => {
    await rolledBack(async (transaction) => {
      await expect(
        transaction
          .insertInto('person')
          .values([
            { name: 'Kōji Example', name_language: 'ja-Latn' },
            { name: 'テスト', name_language: 'ja' },
          ])
          .execute(),
      ).resolves.toHaveLength(1);
    });
  });

  it.each(['english', 'EN', 'ja_JP', 'en-us'])(
    'rejects the language tag %j',
    async (tag) => {
      await rolledBack(async (transaction) => {
        await expect(
          transaction
            .insertInto('person')
            .values({ name: 'Ada Placeholder', name_language: tag })
            .execute(),
        ).rejects.toThrow(/domain language_tag/);
      });
    },
  );
});

describe('rows', () => {
  it('get version 7 UUIDs as keys', async () => {
    await rolledBack(async (transaction) => {
      const { person } = await seed(transaction);
      const { rows } = await sql<{
        version: number;
      }>`select uuid_extract_version(${person}::uuid) as version`.execute(
        transaction,
      );
      expect(rows[0]?.version).toBe(7);
    });
  });

  it('count each update in version', async () => {
    await rolledBack(async (transaction) => {
      const { person } = await seed(transaction);
      const updated = await transaction
        .updateTable('person')
        .set({ name: 'Ada Example' })
        .where('id', '=', person)
        .returning(['version'])
        .executeTakeFirstOrThrow();
      expect(updated.version).toBe(2);
    });
  });
});
