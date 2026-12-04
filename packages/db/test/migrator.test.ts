import { sql } from 'kysely';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { createDatabase } from '../src/database.ts';
import { createMigrator } from '../src/migrator.ts';

const database = createDatabase(inject('databaseUrl'));

afterAll(async () => {
  await database.destroy();
});

describe('createDatabase', () => {
  it('connects to Postgres 18', async () => {
    const { rows } = await sql<{
      server_version_num: string;
    }>`show server_version_num`.execute(database);
    expect(Number(rows[0]?.server_version_num)).toBeGreaterThanOrEqual(180_000);
  });
});

describe('createMigrator', () => {
  it('migrates to the latest version without errors', async () => {
    const { error, results } = await createMigrator(database).migrateToLatest();
    expect(error).toBeUndefined();
    expect(results).toStrictEqual([]);
  });
});
