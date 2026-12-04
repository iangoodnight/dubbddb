import type { Kysely } from 'kysely';

import {
  FileMigrationProvider,
  type MigrationResult,
  Migrator,
} from 'kysely/migration';
import { promises as fs } from 'node:fs';
import path from 'node:path';

import type { Database } from './database.ts';

/**
The folder that holds the migrations, which run in file-name order.
*/
export const migrationFolder = path.join(
  import.meta.dirname,
  '..',
  'migrations',
);

/**
A Kysely migrator for the migrations in `migrationFolder`.
*/
export function createMigrator(database: Kysely<Database>): Migrator {
  return new Migrator({
    db: database,
    provider: new FileMigrationProvider({ fs, migrationFolder, path }),
  });
}

/**
Applies every pending migration and returns what ran. Throws if one fails, in
which case Postgres rolls back the whole run.
*/
export async function migrateToLatest(
  database: Kysely<Database>,
): Promise<MigrationResult[]> {
  const { error, results = [] } =
    await createMigrator(database).migrateToLatest();
  if (error !== undefined) {
    throw new Error('Migrating the database failed.', { cause: error });
  }
  return results;
}
