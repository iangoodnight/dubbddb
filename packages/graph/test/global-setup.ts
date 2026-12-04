import type { TestProject } from 'vitest/node';

import { startNeo4j } from '@dubbddb/testing';

import type { GraphConnection } from '../src/driver.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    /**
    How to reach the Neo4j container the tests share.
    */
    graphConnection: GraphConnection;
  }
}

/**
Starts one Neo4j container for the whole test run, and stops it after.
*/
export default async function setup(
  project: TestProject,
): Promise<() => Promise<void>> {
  const container = await startNeo4j();
  project.provide('graphConnection', {
    password: container.getPassword(),
    url: container.getBoltUri(),
    username: container.getUsername(),
  });
  return async () => {
    await container.stop();
  };
}
