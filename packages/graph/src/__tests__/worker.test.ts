import { createDatabase } from '@dubbddb/db';
import { sql } from 'kysely';
import type { EagerResult } from 'neo4j-driver';
import {
  afterAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
  onTestFinished,
} from 'vitest';

import { createGraph } from '../driver.ts';
import { reset, runJobs, silent } from '../testing/support.ts';
import type { GraphJobFailure } from '../worker.ts';
import { runGraphJobs, startGraphWorker } from '../worker.ts';

const databaseUrl = inject('databaseUrl');
const database = createDatabase(databaseUrl);
const graph = createGraph(inject('graphConnection'));
const context = { database, databaseUrl, graph };

/**
 * How many attempts a job made to fail gets: more than one, so that its first
 * failure isn't its last.
 */
const attempts = 3;

/**
 * Works through the queued jobs once, and returns each failure that `onFailure`
 * was told of.
 */
async function failuresOfOneRun(): Promise<GraphJobFailure[]> {
  const failures: GraphJobFailure[] = [];
  await runGraphJobs({
    connectionString: databaseUrl,
    database,
    graph,
    logger: silent,
    onFailure: (failure) => {
      failures.push(failure);
    },
  });
  return failures;
}

/**
 * Queues a sync job with `payload` under `key`, as the catalog's triggers do,
 * but with a payload the job can't read, so it fails. The job is removed when
 * the test finishes: it stays queued for its next attempt, and `reset` refuses
 * a job that failed.
 */
async function queueFailingJob(payload: unknown, key: string): Promise<void> {
  await sql`
    select graphile_worker.add_job(
      'sync_graph',
      ${JSON.stringify(payload)}::json,
      queue_name => 'graph',
      max_attempts => ${attempts}::smallint,
      job_key => ${key}
    )
  `.execute(database);
  onTestFinished(async () => {
    await sql`select graphile_worker.remove_job(${key})`.execute(database);
  });
}

/**
 * How long a commit waits before it flushes, in microseconds: the most Postgres
 * allows.
 */
const commitDelay = 100_000;

beforeEach(async () => {
  await reset(context);
});

afterAll(async () => {
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * The database URL with a delay on every commit its connections make, as on a
 * server under load. Setting the delay takes a superuser, which the test
 * database's user is.
 */
function withSlowCommits(url: string): string {
  const slow = new URL(url);
  slow.searchParams.set(
    'options',
    `-c commit_delay=${String(commitDelay)} -c commit_siblings=0`,
  );
  return slow.href;
}

/** The test database's URL, with slow commits. */
const slowDatabaseUrl = withSlowCommits(databaseUrl);

describe('runGraphJobs', () => {
  it('runs every queued job, even when commits are slow', async () => {
    await database
      .insertInto('person')
      .values([
        { name: 'Ada Placeholder', nameLanguage: 'en' },
        { name: 'Ada Example', nameLanguage: 'en' },
      ])
      .execute();
    await runJobs({ ...context, databaseUrl: slowDatabaseUrl });
    const { records } = await graph.executeQuery<EagerResult<{ name: string }>>(
      'match (person:Person) return person.name as name order by name',
    );
    expect(records.map((record) => record.get('name'))).toStrictEqual([
      'Ada Example',
      'Ada Placeholder',
    ]);
  });

  it('tells onFailure of a failed job: its task, its row, and the attempt', async () => {
    await queueFailingJob(
      { entity: 'person', id: 'not-an-id' },
      'test:failing-job-with-a-row',
    );
    const failures = await failuresOfOneRun();
    expect(failures).toHaveLength(1);
    const [failure] = failures;
    expect(failure).toMatchObject({
      attempt: 1,
      attempts,
      row: { id: 'not-an-id', table: 'person' },
      task: 'sync_graph',
    });
    expect(failure?.error).toBeInstanceOf(TypeError);
  });

  it('names no row when the job names none', async () => {
    await queueFailingJob('not a job', 'test:failing-job-without-a-row');
    const [failure] = await failuresOfOneRun();
    expect(failure).toMatchObject({ attempt: 1, attempts, task: 'sync_graph' });
    expect(failure).not.toHaveProperty('row');
  });
});

describe('startGraphWorker', () => {
  it('runs queued jobs back to back, even when commits are slow', async () => {
    const names = ['Ada Example', 'Ada Placeholder', 'Ada Sample'];
    await database
      .insertInto('person')
      .values(names.map((name) => ({ name, nameLanguage: 'en' })))
      .execute();
    const worker = await startGraphWorker({
      connectionString: slowDatabaseUrl,
      database,
      graph,
      logger: silent,
    });
    onTestFinished(async () => {
      await worker.stop();
    });
    let finished = 0;
    worker.events.on('job:success', () => {
      finished += 1;
    });
    // A worker that looks for a job and finds none waits for its next poll,
    // so it should find none only once it has run every queued job.
    const finishedWhenIdle = await new Promise<number>((resolve) => {
      worker.events.once('worker:getJob:empty', () => {
        resolve(finished);
      });
    });
    expect(finishedWhenIdle).toBe(names.length);
    const { records } = await graph.executeQuery<EagerResult<{ name: string }>>(
      'match (person:Person) return person.name as name order by name',
    );
    expect(records.map((record) => record.get('name'))).toStrictEqual(names);
  });
});
