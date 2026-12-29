import { migrate } from '@dubbddb/db';
import type { GraphConnection } from '@dubbddb/graph';
import { createGraph } from '@dubbddb/graph';
import type { StartedMailpit } from '@dubbddb/testing';
import { startMailpit, startNeo4j, startPostgres } from '@dubbddb/testing';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  /** What this setup gives the tests, which read it with `inject`. */
  export interface ProvidedContext {
    /** A migrated Postgres, with graphile-worker's schema installed. */
    readonly databaseUrl: string;
    /** How to reach the Neo4j container the tests share. */
    readonly graphConnection: GraphConnection;
    /** Where the tests' Mailpit takes mail, and where its API reads it. */
    readonly mailpit: Pick<StartedMailpit, 'smtp' | 'url'>;
    /**
     * A second migrated database, for writes.test.ts alone. It watches the
     * database's locks, and compares every row before and after a request, so no
     * other file may write there meanwhile.
     */
    readonly quietDatabaseUrl: string;
  }
}

/** The name of the database that one test file has to itself. */
const quietDatabaseName = 'quiet';

/**
 * Starts one Postgres, one Neo4j, and one Mailpit container for the whole test
 * run, migrates Postgres's two databases, warms Neo4j up with a first query,
 * and stops them all afterward.
 */
export default async function setup(
  project: TestProject,
): Promise<() => Promise<void>> {
  const [postgres, neo4j, mailpit] = await Promise.all([
    startPostgres(),
    startNeo4j(),
    startMailpit(),
  ]);
  const databaseUrl = postgres.getConnectionUri();
  const quietDatabaseUrl = new URL(databaseUrl);
  quietDatabaseUrl.pathname = `/${quietDatabaseName}`;
  await postgres.exec([
    'createdb',
    `--username=${postgres.getUsername()}`,
    quietDatabaseName,
  ]);
  await Promise.all([migrate(databaseUrl), migrate(quietDatabaseUrl.href)]);
  const graphConnection = {
    password: neo4j.getPassword(),
    url: neo4j.getBoltUri(),
    username: neo4j.getUsername(),
  };
  await using graph = createGraph(graphConnection);
  await graph.executeQuery('return 1');
  project.provide('databaseUrl', databaseUrl);
  project.provide('graphConnection', graphConnection);
  project.provide('mailpit', { smtp: mailpit.smtp, url: mailpit.url });
  project.provide('quietDatabaseUrl', quietDatabaseUrl.href);
  return async () => {
    await Promise.all([postgres.stop(), neo4j.stop(), mailpit.stop()]);
  };
}
