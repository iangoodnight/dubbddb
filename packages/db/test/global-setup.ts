import type { TestProject } from 'vitest/node';

import { startPostgres } from '@dubbddb/testing';

import { createDatabase } from '../src/database.ts';
import { migrateToLatest } from '../src/migrator.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    /**
    The connection URI of the Postgres container the tests share, migrated
    to the latest schema.
    */
    databaseUrl: string;
  }
}

/**
Starts one Postgres container for the whole test run, migrates it, and stops
it afterward.
*/
export default async function setup(
  project: TestProject,
): Promise<() => Promise<void>> {
  const container = await startPostgres();
  const url = container.getConnectionUri();
  const database = createDatabase(url);
  try {
    await migrateToLatest(database);
  } finally {
    await database.destroy();
  }
  project.provide('databaseUrl', url);
  return async () => {
    await container.stop();
  };
}
