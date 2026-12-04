import type { TestProject } from 'vitest/node';

import { startPostgres } from './postgres.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    /**
    The connection URI of the Postgres container the tests share.
    */
    databaseUrl: string;
  }
}

/**
Starts one Postgres container for the whole test run, and stops it after.
*/
export default async function setup(
  project: TestProject,
): Promise<() => Promise<void>> {
  const container = await startPostgres();
  project.provide('databaseUrl', container.getConnectionUri());
  return async () => {
    await container.stop();
  };
}
