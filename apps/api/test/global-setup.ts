import type { GraphConnection } from '@dubbddb/graph';
import type { TestProject } from 'vitest/node';

import { migrate } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { startNeo4j, startPostgres } from '@dubbddb/testing';

declare module 'vitest' {
  export interface ProvidedContext {
    /**
    A migrated Postgres, with graphile-worker's schema installed.
    */
    databaseUrl: string;
    /**
    How to reach the Neo4j container the tests share.
    */
    graphConnection: GraphConnection;
  }
}

/**
Starts one Postgres and one Neo4j container for the whole test run, migrates
Postgres, warms Neo4j up with a first query, and stops both afterward.
*/
export default async function setup(
  project: TestProject,
): Promise<() => Promise<void>> {
  const [postgres, neo4j] = await Promise.all([startPostgres(), startNeo4j()]);
  const databaseUrl = postgres.getConnectionUri();
  await migrate(databaseUrl);
  const graphConnection = {
    password: neo4j.getPassword(),
    url: neo4j.getBoltUri(),
    username: neo4j.getUsername(),
  };
  const graph = createGraph(graphConnection);
  try {
    await graph.executeQuery('return 1');
  } finally {
    await graph.close();
  }
  project.provide('databaseUrl', databaseUrl);
  project.provide('graphConnection', graphConnection);
  return async () => {
    await Promise.all([postgres.stop(), neo4j.stop()]);
  };
}
