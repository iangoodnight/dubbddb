// Rebuilds the graph from Postgres. It queues a rebuild in graphile-worker's
// `graph` queue, where it can't interleave with sync jobs, then works through
// the queue. If a graph worker is already running, that worker may run the
// rebuild instead. Run it with `pnpm graph:rebuild` from the repository root,
// which reads `.env`.
import { createDatabase } from '@dubbddb/db';
import { sql } from 'kysely';

import { createGraph } from '../src/driver.ts';
import { runGraphJobs } from '../src/worker.ts';

const settings = {
  DATABASE_URL: process.env['DATABASE_URL'],
  NEO4J_PASSWORD: process.env['NEO4J_PASSWORD'],
  NEO4J_URI: process.env['NEO4J_URI'],
  NEO4J_USERNAME: process.env['NEO4J_USERNAME'],
};
const missing = Object.entries(settings)
  .filter(([, value]) => value === undefined || value === '')
  .map(([name]) => name);

if (missing.length > 0) {
  process.stderr.write(
    `${missing.join(', ')} not set. Copy .env.example to .env, or set them in the environment.\n`,
  );
  process.exitCode = 1;
} else {
  const connectionString = settings.DATABASE_URL ?? '';
  const database = createDatabase(connectionString);
  const graph = createGraph({
    password: settings.NEO4J_PASSWORD ?? '',
    url: settings.NEO4J_URI ?? '',
    username: settings.NEO4J_USERNAME ?? '',
  });
  try {
    await sql`
      select graphile_worker.add_job(
        'rebuild_graph',
        queue_name => 'graph',
        job_key => 'rebuild_graph'
      )
    `.execute(database);
    await runGraphJobs({ connectionString, database, graph });
    const { rows } = await sql<{ is_pending: boolean }>`
      select exists (
        select from graphile_worker.jobs
        where task_identifier = 'rebuild_graph'
      ) as is_pending
    `.execute(database);
    process.stdout.write(
      rows[0]?.is_pending === true
        ? 'Queued a rebuild. The graph worker that holds the queue will run it.\n'
        : 'Rebuilt the graph.\n',
    );
  } finally {
    await graph.close();
    await database.destroy();
  }
}
