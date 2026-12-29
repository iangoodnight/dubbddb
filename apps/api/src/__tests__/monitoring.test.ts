import type { ProblemCode } from '@dubbddb/contracts';
import { HttpStatus } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it, vi } from 'vitest';
import { z } from 'zod';

import type { App } from '../app.ts';
import { buildApp } from '../app.ts';
import {
  reportError,
  startMonitoring,
  stopMonitoring,
} from '../lib/monitoring/monitoring.ts';
import type { Report } from '../lib/monitoring/testing.ts';
import {
  flushReports,
  hasIntegration,
  keepReports,
} from '../lib/monitoring/testing.ts';
import { ProblemError } from '../problems.ts';
import { buildAppWithAccounts } from '../testing/accounts.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));
const kept = keepReports();

/**
 * A route for each error the tests cause, each failing with a message of its
 * own, so a test finds its own reports.
 */
const failures: readonly {
  /** The problem to throw, rather than an error of no particular kind. */
  readonly code?: ProblemCode;
  readonly message: string;
  readonly path: string;
  readonly status?: number;
}[] = [
  { message: 'Broken on purpose.', path: '/v1/broken' },
  { message: 'Broken for a reader.', path: '/v1/broken-for-a-reader' },
  {
    message: 'Refused on purpose.',
    path: '/v1/refused',
    status: HttpStatus.BAD_REQUEST,
  },
  {
    code: 'not_found',
    message: 'Refused as a problem.',
    path: '/v1/refused-as-a-problem',
  },
  { message: 'Broken after a refusal.', path: '/v1/broken-after-a-refusal' },
  { message: 'Broken after a request.', path: '/v1/broken-after-a-request' },
];
const { app, url } = await monitoredApp();

afterAll(async () => {
  await app.close();
  await Promise.all([stopMonitoring(), database.destroy(), graph.close()]);
});

/**
 * Adds a route at `path`, which takes a `name`, that fails with `message`,
 * answering with `code`'s problem or with `status`.
 */
function addFailingRoute(
  server: App,
  { code, message, path, status }: (typeof failures)[number],
): void {
  server.get(
    path,
    {
      config: { access: 'public', cacheControl: 'no-store' },
      schema: { querystring: z.strictObject({ name: z.string().optional() }) },
    },
    () => {
      if (code !== undefined) {
        throw new ProblemError(code, message);
      }
      throw Object.assign(
        new Error(message),
        status === undefined ? {} : { statusCode: status },
      );
    },
  );
}

/**
 * The reports for the error whose message is `message`, once at least one has
 * arrived. Sentry can capture an error after its response is sent, so a test
 * waits for the report rather than flushing once.
 */
async function arrivedReportsOf(message: string): Promise<Report[]> {
  await vi.waitFor(async () => {
    await expect(reportsOf(message)).resolves.not.toHaveLength(0);
  });
  return await reportsOf(message);
}

/**
 * Starts Sentry, builds the app with a route for each failure, and has it
 * listen over HTTP. Sentry starts first, as in server.ts, so its Fastify
 * integration attaches to the app. The tests go over HTTP, not `app.inject`,
 * since Sentry reads a request's details from Node's HTTP server, which
 * `inject` bypasses.
 */
async function monitoredApp(): Promise<{ app: App; url: string }> {
  startMonitoring({
    dsn: 'https://public@sentry.invalid/1',
    environment: 'test',
    release: '0.0.0+abc1234',
    transport: kept.transport,
  });
  const monitored = await buildApp({
    corsOrigins: [],
    database,
    graph,
    version: '0.0.0',
  });
  for (const failure of failures) {
    addFailingRoute(monitored, failure);
  }
  return {
    app: monitored,
    url: await monitored.listen({ host: '127.0.0.1', port: 0 }),
  };
}

/** The reports sent so far for the error whose message is `message`. */
async function reportsOf(message: string): Promise<Report[]> {
  await flushReports();
  return kept.reports.filter(
    ({ exception }) =>
      exception?.values.some(({ value }) => value === message) ?? false,
  );
}

describe('error reports', () => {
  it('report an error the API answers with a 5xx', async () => {
    const response = await fetch(`${url}/v1/broken`);
    expect(response.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    const [report] = await arrivedReportsOf('Broken on purpose.');
    expect(report).toMatchObject({
      environment: 'test',
      release: '0.0.0+abc1234',
    });
  });

  it('carry nothing that identifies the reader', async () => {
    await fetch(`${url}/v1/broken-for-a-reader?name=a-readers-query`, {
      headers: {
        authorization: 'Bearer a-token',
        cookie: 'session=a-session',
        'fly-client-ip': '198.51.100.7',
        'user-agent': 'a-browser',
      },
    });
    const reported = JSON.stringify(
      await arrivedReportsOf('Broken for a reader.'),
    );
    expect(reported).not.toContain('a-token');
    expect(reported).not.toContain('a-session');
    expect(reported).not.toContain('198.51.100.7');
    expect(reported).not.toContain('a-readers-query');
    expect(reported).not.toContain('ip_address');
    // The user agent says which browser broke, and no more.
    expect(reported).toContain('a-browser');
  });

  it('leave out an error the API answers with a 4xx', async () => {
    const refused = await fetch(`${url}/v1/refused`);
    expect(refused.status).toBe(HttpStatus.BAD_REQUEST);
    const problem = await fetch(`${url}/v1/refused-as-a-problem`);
    expect(problem.status).toBe(HttpStatus.NOT_FOUND);
    // Errors are reported in the order they happen, so once a later error's
    // report arrives, the refusals' would have too.
    await fetch(`${url}/v1/broken-after-a-refusal`);
    await arrivedReportsOf('Broken after a refusal.');
    await expect(reportsOf('Refused on purpose.')).resolves.toStrictEqual([]);
    await expect(reportsOf('Refused as a problem.')).resolves.toStrictEqual([]);
  });

  it('report an error sent on purpose', async () => {
    reportError(new Error('Sent on purpose.'));
    await expect(arrivedReportsOf('Sent on purpose.')).resolves.toHaveLength(1);
  });
});

describe('error reports for a signed-in account', () => {
  it('carry its id, never its address', async () => {
    await using accounts = await buildAppWithAccounts({ database, graph });
    accounts.app.get(
      '/v1/broken-for-a-curator',
      { config: { access: 'signed-in', cacheControl: 'no-store' } },
      () => {
        throw new Error('Broken for a curator.');
      },
    );
    const curators = await accounts.app.listen({ host: '127.0.0.1', port: 0 });
    const email = `${randomUUID()}@dubbddb.test`;
    const { accountId, cookie } = await accounts.signIn({ email });
    await fetch(`${curators}/v1/broken-for-a-curator`, { headers: { cookie } });
    const [report] = await arrivedReportsOf('Broken for a curator.');
    expect(report?.user).toStrictEqual({ id: accountId });
    expect(JSON.stringify(report)).not.toContain(email);
  });
});

describe('sessions', () => {
  it('are never sent, for the process or its requests', async () => {
    expect(hasIntegration('ProcessSession')).toBe(false);
    await fetch(`${url}/health`);
    // A request's session ends when its response closes, before a later
    // request's error is reported, and a flush sends every session counted.
    await fetch(`${url}/v1/broken-after-a-request`);
    await arrivedReportsOf('Broken after a request.');
    await flushReports();
    expect(kept.itemTypes).toContain('event');
    expect(kept.itemTypes).not.toContain('session');
    expect(kept.itemTypes).not.toContain('sessions');
  });
});
