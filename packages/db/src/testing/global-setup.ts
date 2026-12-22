import { startPostgres } from '@dubbddb/testing';
import type { TestProject } from 'vitest/node';

import { migrate } from '../migrator.ts';

declare module 'vitest' {
  /** What this setup gives the tests, which read it with `inject`. */
  export interface ProvidedContext {
    /**
     * The connection URI of the Postgres container the tests share, migrated
     * to the latest schema.
     */
    readonly databaseUrl: string;
  }
}

/**
 * Starts one Postgres container for the whole test run, migrates it, and stops
 * it afterward.
 */
export default async function setup(
  project: TestProject,
): Promise<() => Promise<void>> {
  const container = await startPostgres();
  const url = container.getConnectionUri();
  await migrate(url);
  project.provide('databaseUrl', url);
  return async () => {
    await container.stop();
  };
}
