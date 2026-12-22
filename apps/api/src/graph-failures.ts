import type { GraphJobFailure } from '@dubbddb/graph';

import { reportError } from './lib/monitoring/monitoring.ts';

/**
 * Reports a graph job's failed attempt to Sentry when it's the job's first or
 * its last (ADR 0020). graphile-worker retries a failed job after a longer wait
 * each time, 25 attempts over about four days unless the job says otherwise, so
 * the first report alerts within seconds and the last says the worker gave up.
 * The attempts between show only in the worker's logs, which keeps a job that
 * never succeeds to two reports, and a bad release that fails many jobs from
 * spending the month's reports. Each report names the job's task, the row it
 * projects, by table and id, and the attempt, never what the row holds.
 */
export function reportGraphJobFailure({
  attempt,
  attempts,
  error,
  row,
  task,
}: GraphJobFailure): void {
  if (attempt > 1 && attempt < attempts) {
    return;
  }
  reportError(error, {
    tags: {
      'job.attempt': `${String(attempt)} of ${String(attempts)}`,
      'job.task': task,
      ...(row !== undefined && { 'job.row': row.id, 'job.table': row.table }),
    },
  });
}
