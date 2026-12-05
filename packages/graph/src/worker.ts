import type { Database } from '@dubbddb/db';
import type { TaskList } from 'graphile-worker';
import type { Kysely } from 'kysely';
import type { Driver } from 'neo4j-driver';

import { parseGraphSyncJob, syncEntity } from './sync.ts';

/**
The worker's tasks. The catalog's triggers queue `sync_graph` jobs; see
packages/db/migrations/0002-graph-sync.ts.
*/
export function graphTasks(
  database: Kysely<Database>,
  graph: Driver,
): TaskList {
  return {
    sync_graph: async (payload) => {
      await syncEntity(database, graph, parseGraphSyncJob(payload));
    },
  };
}
