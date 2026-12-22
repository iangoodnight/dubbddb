import { migrate } from '@dubbddb/db';
import { startNeo4j, startPostgres } from '@dubbddb/testing';
import type { TestProject } from 'vitest/node';

import type { GraphConnection } from '../driver.ts';

declare module 'vitest' {
  /** What this setup gives the tests, which read it with `inject`. */
  export interface ProvidedContext {
    /** A migrated Postgres, with graphile-worker's schema installed. */
    readonly databaseUrl: string;
    /** How to reach the Neo4j container the tests share. */
    readonly graphConnection: GraphConnection;
  }
}

/**
 * Starts one Postgres and one Neo4j container for the whole test run, migrates
 * Postgres, and stops both afterward.
 */
export default async function setup(
  project: TestProject,
): Promise<() => Promise<void>> {
  const [postgres, neo4j] = await Promise.all([startPostgres(), startNeo4j()]);
  const databaseUrl = postgres.getConnectionUri();
  await migrate(databaseUrl);
  project.provide('databaseUrl', databaseUrl);
  project.provide('graphConnection', {
    password: neo4j.getPassword(),
    url: neo4j.getBoltUri(),
    username: neo4j.getUsername(),
  });
  return async () => {
    await Promise.all([postgres.stop(), neo4j.stop()]);
  };
}
