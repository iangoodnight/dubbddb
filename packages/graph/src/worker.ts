import type { Database } from '@dubbddb/db';
import { isRecord } from '@goodnight-dev/predicate';
import type { Logger, Runner, TaskList, WorkerEvents } from 'graphile-worker';
import { run, runOnce } from 'graphile-worker';
import type { Kysely } from 'kysely';
import type { Driver } from 'neo4j-driver';
import { EventEmitter } from 'node:events';

import { rebuildGraph } from './rebuild.ts';
import { parseGraphSyncJob, syncEntity } from './sync.ts';

/** A failed attempt at a graph job. */
export interface GraphJobFailure {
  /** The attempt that failed, counting from 1. */
  readonly attempt: number;
  /**
   * How many attempts the job gets. graphile-worker retries a failed job later,
   * each time after a longer wait, until this many have failed.
   */
  readonly attempts: number;
  /** What the attempt threw. */
  readonly error: unknown;
  /** The row that a sync job's payload names, when it names one. */
  readonly row?: GraphJobRow;
  /** The job's task: `sync_graph` or `rebuild_graph`. */
  readonly task: string;
}

/** A catalog row, named by its table and its id, never by what it holds. */
export interface GraphJobRow {
  readonly id: string;
  readonly table: string;
}

/**
 * What `startGraphWorker` and `runGraphJobs` need: both databases, and
 * optionally a logger and a function to call when a job fails.
 */
export interface GraphJobsOptions {
  readonly connectionString: string;
  readonly database: Kysely<Database>;
  readonly graph: Driver;
  readonly logger?: Logger;
  /**
   * Called with each failed attempt at a job, as it fails, so that the caller
   * can report it. graphile-worker catches what a job throws, so the worker's
   * logs would otherwise be the only place a failure shows.
   */
  readonly onFailure?: (failure: GraphJobFailure) => void;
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
  onFailure,
}: GraphJobsOptions): Promise<void> {
  await runOnce({
    concurrency: 1,
    connectionString,
    maxPoolSize: 1,
    taskList: graphTasks(database, graph),
    ...(logger !== undefined && { logger }),
    ...failureEvents(onFailure),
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
  onFailure,
}: GraphJobsOptions): Promise<Runner> {
  return await run({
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
    ...failureEvents(onFailure),
  });
}

/**
 * The events through which graphile-worker tells `onFailure` of each failed
 * attempt at a job, as options to spread into its own, or none without it. The
 * events stay in this package, so that callers depend on `GraphJobFailure`
 * alone.
 */
function failureEvents(onFailure: GraphJobsOptions['onFailure']): {
  events?: WorkerEvents;
} {
  if (onFailure === undefined) {
    return {};
  }
  // eslint-disable-next-line unicorn/prefer-event-target -- graphile-worker takes its events as a Node EventEmitter.
  const events: WorkerEvents = new EventEmitter();
  events.on('job:error', ({ error, job }) => {
    const row = rowNamedBy(job.payload);
    onFailure({
      attempt: job.attempts,
      attempts: job.max_attempts,
      error,
      task: job.task_identifier,
      ...(row !== undefined && { row }),
    });
  });
  return { events };
}

/**
 * The row that a job's payload names, by its `entity`, the row's table, and its
 * `id`. A failure reports the names even when they aren't valid, which may be
 * why the job failed.
 */
function rowNamedBy(payload: unknown): GraphJobRow | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }
  const { entity, id } = payload;
  return typeof entity === 'string' && typeof id === 'string'
    ? { id, table: entity }
    : undefined;
}
