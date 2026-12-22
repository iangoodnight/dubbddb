import type { Database } from '@dubbddb/db';
import type { Logger, Runner, TaskList } from 'graphile-worker';
import { run, runOnce } from 'graphile-worker';
import type { Kysely } from 'kysely';
import type { Driver } from 'neo4j-driver';

import { rebuildGraph } from './rebuild.ts';
import { parseGraphSyncJob, syncEntity } from './sync.ts';

/**
 * What `startGraphWorker` and `runGraphJobs` need: both databases, and
 * optionally a logger.
 */
export interface GraphJobsOptions {
  readonly connectionString: string;
  readonly database: Kysely<Database>;
  readonly graph: Driver;
  readonly logger?: Logger;
}

/**
 * The worker's tasks. Both run in graphile-worker's `graph` queue, one job at a
 * time, so a rebuild never interleaves with a sync. The catalog's triggers
 * queue `sync_graph` (packages/db/migrations/0002-graph-sync.ts), and `pnpm
 * graph:rebuild` queues `rebuild_graph`.
 */
export function graphTasks(
  database: Kysely<Database>,
  graph: Driver,
): TaskList {
  return {
    rebuild_graph: async (_payload, { logger }) => {
      const counts = await rebuildGraph(database, graph);
      logger.info(`Rebuilt the graph: ${JSON.stringify(counts)}`);
    },
    sync_graph: async (payload) => {
      await syncEntity(database, graph, parseGraphSyncJob(payload));
    },
  };
}

/**
 * Works through the queued graph jobs and returns once no job is left that it
 * can run, as when another worker holds the queue. graphile-worker finishes a
 * job by deleting it and unlocking its queue, then fetches the next job without
 * waiting for that to commit. On separate connections, the fetch can find the
 * queue still locked by the job just finished and end the run with jobs left,
 * and since `runOnce` can resolve before the commit too, calling it again can
 * find the same lock. One connection runs the two queries in order, so each
 * fetch sees the previous job finished.
 */
export async function runGraphJobs({
  connectionString,
  database,
  graph,
  logger,
}: GraphJobsOptions): Promise<void> {
  await runOnce({
    concurrency: 1,
    connectionString,
    maxPoolSize: 1,
    taskList: graphTasks(database, graph),
    ...(logger !== undefined && { logger }),
  });
}

/**
 * Starts a worker that runs graph jobs as they're queued, until it's stopped.
 */
export async function startGraphWorker({
  connectionString,
  database,
  graph,
  logger,
}: GraphJobsOptions): Promise<Runner> {
  return run({
    // The graph queue already runs one job at a time; one slot keeps this
    // worker from holding connections it can't use.
    concurrency: 1,
    connectionString,
    // graphile-worker finishes a job by deleting it and unlocking its queue,
    // then fetches the next job without waiting for that to commit. On another
    // connection, the fetch can find the queue still locked by the job just
    // finished, and the worker then sleeps until its next poll, two seconds
    // later, unless a new job wakes it. One connection listens for new jobs,
    // so with two, the queries share the other and run in order, and each
    // fetch sees the previous job finished.
    maxPoolSize: 2,
    // No scheduled jobs, which also keeps it from looking for a crontab file.
    parsedCronItems: [],
    taskList: graphTasks(database, graph),
    ...(logger !== undefined && { logger }),
  });
}
