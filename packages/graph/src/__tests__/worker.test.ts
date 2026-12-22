import { createDatabase } from '@dubbddb/db';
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
import { startGraphWorker } from '../worker.ts';

const databaseUrl = inject('databaseUrl');
const database = createDatabase(databaseUrl);
const graph = createGraph(inject('graphConnection'));
const context = { database, databaseUrl, graph };

/**
 * How long a commit waits before it flushes, in microseconds: the most Postgres
 * allows.
 */
const commitDelay = 100_000;

afterAll(async () => {
  await Promise.all([database.destroy(), graph.close()]);
});

beforeEach(async () => {
  await reset(context);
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
