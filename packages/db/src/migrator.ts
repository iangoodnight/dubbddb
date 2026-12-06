import type { Kysely } from 'kysely';

import { Logger, runMigrations } from 'graphile-worker';
import {
  FileMigrationProvider,
  type MigrationResult,
  Migrator,
} from 'kysely/migration';
import { promises as fs } from 'node:fs';
import path from 'node:path';

import { createDatabase, type Database } from './database.ts';

/**
Passes on graphile-worker's warnings and errors, and drops the rest.
*/
function logWarnings(
  level: 'debug' | 'error' | 'info' | 'warning',
  message: string,
): void {
  if (level === 'error' || level === 'warning') {
    process.stderr.write(`graphile-worker: ${message}\n`);
  }
}

const quietLogger = new Logger(() => logWarnings);

/**
The folder that holds the migrations, which run in file-name order.
*/
export const migrationFolder = path.join(
  import.meta.dirname,
  '..',
  'migrations',
);

/**
A Kysely migrator for the migrations in `migrationFolder`. Migrations are SQL
and use Postgres's own names, so the migrator runs without the camelCase
plugin that `createDatabase` adds.
*/
export function createMigrator(database: Kysely<Database>): Migrator {
  return new Migrator({
    db: database.withoutPlugins(),
    provider: new FileMigrationProvider({ fs, migrationFolder, path }),
  });
}

/**
Installs graphile-worker's schema, where the catalog's triggers queue jobs, then
applies every pending catalog migration to the database at `connectionString`.
Returns the catalog migrations that ran, and throws if one fails.
*/
export async function migrate(
  connectionString: string,
): Promise<MigrationResult[]> {
  await runMigrations({ connectionString, logger: quietLogger });
  const database = createDatabase(connectionString);
  try {
    return await migrateToLatest(database);
  } finally {
    await database.destroy();
  }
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
