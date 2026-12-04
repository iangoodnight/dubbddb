import type { Kysely } from 'kysely';

import { FileMigrationProvider, Migrator } from 'kysely/migration';
import { promises as fs } from 'node:fs';
import path from 'node:path';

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
export function createMigrator(database: Kysely<unknown>): Migrator {
  return new Migrator({
    db: database,
    provider: new FileMigrationProvider({ fs, migrationFolder, path }),
  });
}
