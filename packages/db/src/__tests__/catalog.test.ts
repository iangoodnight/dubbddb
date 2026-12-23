import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { afterAll, describe, expect, inject, it } from 'vitest';

import type { Database } from '../database.ts';
import { createDatabase } from '../database.ts';
import {
  checkDeferredConstraints,
  rolledBack,
} from '../testing/transactions.ts';

const database = createDatabase(inject('databaseUrl'));

afterAll(async () => {
  await database.destroy();
});

/** Inserts a main-role credit for the seeded person, character, and dub. */
async function insertCredit(
  transaction: Kysely<Database>,
  ids: Readonly<Awaited<ReturnType<typeof seed>>>,
): Promise<string> {
  const { id } = await transaction
    .insertInto('credit')
    .values({
      characterId: ids.character,
      personId: ids.person,
      productionId: ids.production,
      role: 'main',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  return id;
}

/** Inserts one fictional work, dub, person, character, and source. */
async function seed(transaction: Kysely<Database>) {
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
    await rolledBack(database, async (transaction) => {
      const ids = await seed(transaction);
      const credit = await insertCredit(transaction, ids);
      await transaction
        .insertInto('creditSource')
        .values({
          creditId: credit,
          detail: 'Episode 1',
          sourceId: ids.source,
        })
        .execute();
      await expect(
        checkDeferredConstraints(transaction),
      ).resolves.toBeUndefined();
    });
  });

  it('rejects a credit that cites no source', async () => {
    await rolledBack(database, async (transaction) => {
      await insertCredit(transaction, await seed(transaction));
      await expect(checkDeferredConstraints(transaction)).rejects.toThrow(
        /cites no source/v,
      );
    });
  });

  it('rejects removing the last source that a credit cites', async () => {
    await rolledBack(database, async (transaction) => {
      const ids = await seed(transaction);
      const credit = await insertCredit(transaction, ids);
      await transaction
        .insertInto('creditSource')
        .values({ creditId: credit, sourceId: ids.source })
        .execute();
      await checkDeferredConstraints(transaction);
      await expect(
        transaction
          .deleteFrom('creditSource')
          .where('creditId', '=', credit)
          .execute(),
      ).rejects.toThrow(/would cite no source/v);
    });
  });

  it('allows one credit per person, character, and production', async () => {
    await rolledBack(database, async (transaction) => {
      const ids = await seed(transaction);
      await insertCredit(transaction, ids);
      await expect(insertCredit(transaction, ids)).rejects.toThrow(
        /credit_person_id_character_id_production_id_key/v,
      );
    });
  });
});

describe('production', () => {
  it('allows one original production per work', async () => {
    await rolledBack(database, async (transaction) => {
      const { work } = await seed(transaction);
      const original = {
        isOriginal: true,
        language: 'ja',
        workId: work,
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
      ).rejects.toThrow(/production_one_original_per_work/v);
    });
  });
});

describe('names and language tags', () => {
  it.each(['', ' Ada', 'Ada ', 'Ada\nPlaceholder', 'Kōji'])(
    'rejects the name %j',
    async (name) => {
      await rolledBack(database, async (transaction) => {
        await expect(
          transaction
            .insertInto('person')
            .values({ name, nameLanguage: 'en' })
            .execute(),
        ).rejects.toThrow(/domain label/v);
      });
    },
  );

  it('accepts names in other scripts', async () => {
    await rolledBack(database, async (transaction) => {
      await expect(
        transaction
          .insertInto('person')
          .values([
            { name: 'Kōji Example', nameLanguage: 'ja-Latn' },
            { name: 'テスト', nameLanguage: 'ja' },
          ])
          .execute(),
      ).resolves.toHaveLength(1);
    });
  });

  it.each(['english', 'EN', 'ja_JP', 'en-us'])(
    'rejects the language tag %j',
    async (tag) => {
      await rolledBack(database, async (transaction) => {
        await expect(
          transaction
            .insertInto('person')
            .values({ name: 'Ada Placeholder', nameLanguage: tag })
            .execute(),
        ).rejects.toThrow(/domain language_tag/v);
      });
    },
  );
});

describe('rows', () => {
  it('get version 7 UUIDs as keys', async () => {
    const uuidVersion = 7;
    await rolledBack(database, async (transaction) => {
      const { person } = await seed(transaction);
      const { rows } = await sql<{
        version: number;
      }>`select uuid_extract_version(${person}::uuid) as version`.execute(
        transaction,
      );
      expect(rows[0]?.version).toBe(uuidVersion);
    });
  });

  it('count each update in version', async () => {
    await rolledBack(database, async (transaction) => {
      const { person } = await seed(transaction);
      const before = await transaction
        .selectFrom('person')
        .select('version')
        .where('id', '=', person)
        .executeTakeFirstOrThrow();
      const updated = await transaction
        .updateTable('person')
        .set({ name: 'Ada Example' })
        .where('id', '=', person)
        .returning(['version'])
        .executeTakeFirstOrThrow();
      expect(updated.version).toBe(before.version + 1);
    });
  });
});
