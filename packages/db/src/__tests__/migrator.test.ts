import { sql } from 'kysely';
import { readdir } from 'node:fs/promises';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { createDatabase } from '../database.ts';
import {
  createMigrator,
  migrate,
  migrateToLatest,
  migrationFolder,
} from '../migrator.ts';
import { rolledBack } from '../testing/transactions.ts';

const database = createDatabase(inject('databaseUrl'));

afterAll(async () => {
  await database.destroy();
});

describe('createDatabase', () => {
  it('connects to Postgres 18', async () => {
    // server_version_num for Postgres 18.0.
    const postgres18 = 180_000;
    const { rows } = await sql<{
      version: number;
    }>`select current_setting('server_version_num')::int as version`.execute(
      database,
    );
    expect(rows[0]?.version).toBeGreaterThanOrEqual(postgres18);
  });

  it('names columns in camelCase', async () => {
    await rolledBack(database, async (transaction) => {
      const person = await transaction
        .insertInto('person')
        .values({ name: 'Ada Placeholder', nameLanguage: 'en' })
        .returning(['nameLanguage'])
        .executeTakeFirstOrThrow();
      expect(person).toStrictEqual({ nameLanguage: 'en' });
    });
  });
});

describe('migrate', () => {
  it('has applied every migration in the folder', async () => {
    const files = await readdir(migrationFolder);
    const migrations = await createMigrator(database).getMigrations();
    expect(migrations.map(({ name }) => `${name}.ts`)).toStrictEqual(
      files
        .filter((file) => file.endsWith('.ts'))
        .toSorted((left, right) => left.localeCompare(right)),
    );
    expect(
      migrations.filter(({ executedAt }) => executedAt === undefined),
    ).toStrictEqual([]);
  });

  it('does nothing once the database is up to date', async () => {
    await expect(migrate(inject('databaseUrl'))).resolves.toStrictEqual([]);
  });
});

describe('migrateToLatest', () => {
  it('throws when migrating fails, with the cause', async () => {
    // Nothing listens on port 1.
    await using unreachable = createDatabase('postgres://127.0.0.1:1/none');
    await expect(migrateToLatest(unreachable)).rejects.toMatchObject({
      cause: { code: 'ECONNREFUSED' },
      message: 'Migrating the database failed.',
    });
  });
});
