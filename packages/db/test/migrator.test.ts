import { sql } from 'kysely';
import { readdir } from 'node:fs/promises';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { createDatabase } from '../src/database.ts';
import {
  createMigrator,
  migrateToLatest,
  migrationFolder,
} from '../src/migrator.ts';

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

describe('migrateToLatest', () => {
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
    await expect(migrateToLatest(database)).resolves.toStrictEqual([]);
  });
});
