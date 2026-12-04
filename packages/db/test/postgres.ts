import {
  PostgreSqlContainer,
  type StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';

const composeFile = new URL('../../../infra/compose.yaml', import.meta.url);

/**
The Postgres image that the local stack pins. Tests run against the same
build, so an image update from Dependabot is tested before it merges.
*/
export async function postgresImage(): Promise<string> {
  const compose: unknown = parse(await readFile(composeFile, 'utf8'));
  if (
    typeof compose === 'object' &&
    compose !== null &&
    'services' in compose &&
    typeof compose.services === 'object' &&
    compose.services !== null &&
    'postgres' in compose.services &&
    typeof compose.services.postgres === 'object' &&
    compose.services.postgres !== null &&
    'image' in compose.services.postgres &&
    typeof compose.services.postgres.image === 'string'
  ) {
    return compose.services.postgres.image;
  }
  throw new Error(`${composeFile.pathname} has no image for postgres.`);
}

/**
Starts a throwaway Postgres container from the local stack's image.
*/
export async function startPostgres(): Promise<StartedPostgreSqlContainer> {
  return new PostgreSqlContainer(await postgresImage()).start();
}
