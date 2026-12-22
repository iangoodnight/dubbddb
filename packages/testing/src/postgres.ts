import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { PostgreSqlContainer } from '@testcontainers/postgresql';

import { composeImage } from './compose.ts';

/** Starts a throwaway Postgres container from the local stack's image. */
export async function startPostgres(): Promise<StartedPostgreSqlContainer> {
  return await new PostgreSqlContainer(await composeImage('postgres')).start();
}
