import type { StartedNeo4jContainer } from '@testcontainers/neo4j';
import { Neo4jContainer } from '@testcontainers/neo4j';

import { composeImage } from './compose.ts';

/** Starts a throwaway Neo4j container from the local stack's image. */
export async function startNeo4j(): Promise<StartedNeo4jContainer> {
  return await new Neo4jContainer(await composeImage('neo4j'))
    .withPassword('throwaway-test-password')
    .start();
}
