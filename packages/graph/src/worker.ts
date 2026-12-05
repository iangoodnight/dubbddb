import type { Database } from '@dubbddb/db';
import type { Driver } from 'neo4j-driver';

import { type Logger, runOnce, type TaskList } from 'graphile-worker';
import { type Kysely, sql } from 'kysely';

import { rebuildGraph } from './rebuild.ts';
import { parseGraphSyncJob, syncEntity } from './sync.ts';

/**
What `runGraphJobs` needs: both databases, and optionally a logger.
*/
export interface GraphJobsOptions {
  readonly connectionString: string;
  readonly database: Kysely<Database>;
  readonly graph: Driver;
  readonly logger?: Logger;
}

/**
The worker's tasks. Both run in graphile-worker's `graph` queue, one job at a
time, so a rebuild never interleaves with a sync. The catalog's triggers queue
`sync_graph` (packages/db/migrations/0002-graph-sync.ts), and
`pnpm graph:rebuild` queues `rebuild_graph`.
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
Works through the queued graph jobs and returns. graphile-worker's `runOnce`
can stop after a job or two on a named queue, which still looks locked by the
job it just finished, so this calls it until no runnable job is left. It also
stops when a round makes no progress, as when another worker holds the queue.
*/
export async function runGraphJobs({
  connectionString,
  database,
  graph,
  logger,
}: GraphJobsOptions): Promise<void> {
  const taskList = graphTasks(database, graph);
  let remaining = await runnableJobs(database);
  while (remaining > 0) {
    await runOnce({
      concurrency: 1,
      connectionString,
      taskList,
      ...(logger !== undefined && { logger }),
    });
    const left = await runnableJobs(database);
    if (left >= remaining) {
      return;
    }
    remaining = left;
  }
}

/**
Counts the graph jobs that could run now.
*/
async function runnableJobs(database: Kysely<Database>): Promise<number> {
  const { rows } = await sql<{ count: number }>`
    select count(*)::int as count from graphile_worker.jobs
    where queue_name = 'graph' and locked_at is null and run_at <= now()
      and attempts < max_attempts
  `.execute(database);
  return rows[0]?.count ?? 0;
}
