// Every write to an entity that the graph carries queues a graphile-worker job
// in the same transaction, so the job queue doubles as the outbox
// (docs/decisions/0003-graph-projection.md). A rolled-back write leaves no job,
// and a committed one always has one. The job carries only the table and the
// row's id; the worker reads the row's current state when it runs.
import type { Kysely } from 'kysely';
import { sql } from 'kysely';

const projectedTables = [
  'character',
  'credit',
  'person',
  'production',
  'work',
] as const;

export async function up(database: Kysely<unknown>): Promise<void> {
  // Every graph job goes in the `graph` queue, which graphile-worker runs one
  // job at a time, even across workers, so a rebuild never interleaves with a
  // sync. The job key collapses repeated edits of one row into one pending job.
  await sql`
    create function queue_graph_sync() returns trigger
    language plpgsql as $$
    declare
      row_id uuid := case when tg_op = 'DELETE' then old.id else new.id end;
    begin
      perform graphile_worker.add_job(
        'sync_graph',
        json_build_object('entity', tg_table_name, 'id', row_id),
        queue_name => 'graph',
        job_key => tg_table_name || ':' || row_id
      );
      return null;
    end;
    $$
  `.execute(database);

  for (const table of projectedTables) {
    await sql`
      create trigger queue_graph_sync
        after insert or update or delete on ${sql.table(table)}
        for each row execute function queue_graph_sync()
    `.execute(database);
  }
}
