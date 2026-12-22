import type { GraphJobFailure } from '@dubbddb/graph';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { reportGraphJobFailure } from '../graph-failures.ts';
import {
  startMonitoring,
  stopMonitoring,
} from '../lib/monitoring/monitoring.ts';
import type { Report } from '../lib/monitoring/testing.ts';
import { flushReports, keepReportsIn } from '../lib/monitoring/testing.ts';

const reports: Report[] = [];

beforeAll(() => {
  startMonitoring({
    dsn: 'https://public@sentry.invalid/1',
    environment: 'test',
    release: '0.0.0+abc1234',
    transport: keepReportsIn(reports),
  });
});

beforeEach(() => {
  reports.length = 0;
});

afterAll(async () => {
  await stopMonitoring();
});

/** How many attempts graphile-worker gives a job unless it says otherwise. */
const attempts = 25;

/** The attempt after a job's first, which is neither its first nor its last. */
const secondAttempt = 2;

/** The row the failing jobs project. */
const row = { id: randomUUID(), table: 'person' };

/**
 * A sync job's failed `attempt`, failing with `message`. Each test fails with a
 * message of its own, since Sentry drops a report that repeats the one before.
 */
function failure(attempt: number, message: string): GraphJobFailure {
  return {
    attempt,
    attempts,
    error: new Error(message),
    row,
    task: 'sync_graph',
  };
}

/** Reports `failures`, and returns the reports that reach Sentry. */
async function reported(
  ...failures: readonly GraphJobFailure[]
): Promise<Report[]> {
  for (const each of failures) {
    reportGraphJobFailure(each);
  }
  await flushReports();
  return reports;
}

describe('reportGraphJobFailure', () => {
  it("reports a job's first failed attempt, with its task, row, and attempt", async () => {
    const [report, ...others] = await reported(
      failure(1, 'Failed on the first attempt.'),
    );
    expect(others).toHaveLength(0);
    expect(report).toMatchObject({
      environment: 'test',
      exception: { values: [{ value: 'Failed on the first attempt.' }] },
      release: '0.0.0+abc1234',
      tags: {
        'job.attempt': '1 of 25',
        'job.row': row.id,
        'job.table': 'person',
        'job.task': 'sync_graph',
      },
    });
  });

  it('reports the attempt that uses up its tries', async () => {
    const [report] = await reported(
      failure(attempts, 'Failed on the last attempt.'),
    );
    expect(report).toMatchObject({ tags: { 'job.attempt': '25 of 25' } });
  });

  it('leaves out the attempts between', async () => {
    await expect(
      reported(
        failure(secondAttempt, 'Failed on the second attempt.'),
        failure(attempts - 1, 'Failed on the next to last attempt.'),
      ),
    ).resolves.toHaveLength(0);
  });

  it('reports a job of one attempt once', async () => {
    const [report, ...others] = await reported({
      ...failure(1, 'Failed on its only attempt.'),
      attempts: 1,
    });
    expect(others).toHaveLength(0);
    expect(report).toMatchObject({ tags: { 'job.attempt': '1 of 1' } });
  });

  it('names no row when the job names none', async () => {
    const [report] = await reported({
      attempt: 1,
      attempts,
      error: new Error('Failed to rebuild.'),
      task: 'rebuild_graph',
    });
    expect(report?.['tags']).toStrictEqual({
      'job.attempt': '1 of 25',
      'job.task': 'rebuild_graph',
    });
  });

  it('carries nothing about readers', async () => {
    const [report] = await reported(failure(1, 'Failed with no reader.'));
    expect(report).toBeDefined();
    expect(report).not.toHaveProperty('user');
    expect(report).not.toHaveProperty('request');
  });
});
