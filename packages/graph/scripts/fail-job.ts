// Queues a graph job made to fail, to rehearse the graph worker's reports to
// Sentry (docs/recipes/production.md). The job names a row that can't exist and
// gets one attempt, so the running worker fails it once, reports it, and gives
// up on it; the script then checks that it failed, and removes it. Run it on the
// worker's machine, which has the settings:
//
//   fly ssh console --app <app> --process-group worker \
//     --command 'node packages/graph/scripts/fail-job.ts'
import type { Database } from '@dubbddb/db';
import { createDatabase } from '@dubbddb/db';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { setTimeout as delay } from 'node:timers/promises';

/**
 * The job's key, which finds it again to remove it, and which replaces a job an
 * earlier run left behind.
 */
const jobKey = 'rehearsal:failing-job';

/**
 * How long the worker gets to fail the job, in milliseconds. It hears of a new
 * job at once, unless another job in the queue, such as a rebuild, is running.
 */
const patience = 15_000;

/** Whether the worker has tried the job and failed. */
async function hasFailed(database: Kysely<Database>): Promise<boolean> {
  const { rows } = await sql<{ failed: boolean }>`
    select exists (
      select from graphile_worker.jobs
      where key = ${jobKey} and last_error is not null
    ) as failed
  `.execute(database);
  return rows[0]?.failed ?? false;
}

const databaseUrl = process.env['DATABASE_URL'];

if (databaseUrl === undefined || databaseUrl === '') {
  process.stderr.write(
    'DATABASE_URL not set. Run this on the graph worker’s machine, which has it.\n',
  );
  process.exitCode = 1;
} else {
  await using database = createDatabase(databaseUrl);
  // The payload names a person, so that the report carries a table and a row,
  // with an id no row can have, so that the job fails to read it.
  await sql`
    select graphile_worker.add_job(
      'sync_graph',
      json_build_object('entity', 'person', 'id', 'rehearsal'),
      queue_name => 'graph',
      max_attempts => 1,
      job_key => ${jobKey}
    )
  `.execute(database);
  await delay(patience);
  const failed = await hasFailed(database);
  await sql`select graphile_worker.remove_job(${jobKey})`.execute(database);
  if (failed) {
    process.stdout.write(
      'The graph worker failed the job. Its report should reach Sentry within a minute.\n',
    );
  } else {
    process.stderr.write(
      'No graph worker failed the job in time, so it was removed. Is the worker running, or busy with a rebuild?\n',
    );
    process.exitCode = 1;
  }
}
