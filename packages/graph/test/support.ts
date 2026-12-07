import type { Database } from '@dubbddb/db';
import type { Driver } from 'neo4j-driver';

import { Logger } from 'graphile-worker';
import { type Kysely, sql } from 'kysely';

import { applySchema } from '../src/schema.ts';
import { runGraphJobs } from '../src/worker.ts';

const discard = (): undefined => undefined;

/**
A graphile-worker logger that drops what it's given, to keep the test output
clear.
*/
export const silent = new Logger(() => discard);

/**
The clients a test file shares, and the URL graphile-worker connects with.
*/
export interface TestContext {
  readonly database: Kysely<Database>;
  readonly databaseUrl: string;
  readonly graph: Driver;
}

/**
Empties the catalog, the job queue, and the graph.
*/
export async function reset(context: TestContext): Promise<void> {
  await sql`
    truncate table credit_source, credit, source, person_alias, person,
      "character", production, work
  `.execute(context.database);
  await runJobs(context);
  await context.graph.executeQuery('match (node) detach delete node');
  await applySchema(context.graph);
}

/**
Runs every queued job, the way the worker would, then returns. A job that fails
is retried later rather than reported, and no other worker runs in the tests to
take a job left queued, so either one fails the test instead.
*/
export async function runJobs({
  database,
  databaseUrl,
  graph,
}: TestContext): Promise<void> {
  await runGraphJobs({
    connectionString: databaseUrl,
    database,
    graph,
    logger: silent,
  });
  const { rows } = await sql<{ error: null | string; key: null | string }>`
    select key, last_error as error from graphile_worker.jobs
    where last_error is not null or run_at <= now()
  `.execute(database);
  if (rows.length > 0) {
    throw new Error(
      `Graph jobs failed or were left queued: ${JSON.stringify(rows)}`,
    );
  }
}

/**
Every node and relationship in the graph, in a stable order.
*/
export async function snapshot(graph: Driver): Promise<unknown[]> {
  const { records } = await graph.executeQuery(
    `match (node)
      optional match (node)-[link]->(target)
      return labels(node) as labels, properties(node) as properties,
        type(link) as link, target.id as target
      order by node.id, link, target`,
  );
  return records.map((record) => record.toObject());
}
