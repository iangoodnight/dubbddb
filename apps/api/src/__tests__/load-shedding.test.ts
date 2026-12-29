import { HttpStatus } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { eventLoopUtilization } from 'node:perf_hooks';
import { afterAll, describe, expect, inject, it, vi } from 'vitest';

import type { App } from '../app.ts';
import { buildApp } from '../app.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));

afterAll(async () => {
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * How long `/v1/slow` keeps the event loop busy, in milliseconds, with a limit
 * that is shorter and one that no test reaches.
 */
const busyFor = 100;
const shortLimit = 50;
const longLimit = 60_000;

/**
 * Builds the app with two routes: `/v1/quick`, and `/v1/slow`, which keeps the
 * event loop busy for `busyFor`, then answers with the status that `/v1/quick`
 * gets before the loop can catch up, as a request that waited behind it would.
 */
async function buildBusyApp(shedLoadAfter: number): Promise<App> {
  const app = await buildApp({
    corsOrigins: [],
    database,
    graph,
    shedLoadAfter,
    version: '0.0.0',
  });
  const config = { access: 'public', cacheControl: 'no-store' } as const;
  app.get('/v1/quick', { config }, () => ({}));
  app.get('/v1/slow', { config }, async () => {
    keepBusy();
    return { behindIt: await quickStatus(app) };
  });
  return app;
}

/** Waits until the event loop has had a moment with nothing to run. */
async function catchUp(): Promise<void> {
  const { idle } = eventLoopUtilization();
  await vi.waitUntil(() => eventLoopUtilization().idle > idle);
}

/** Keeps the event loop busy for `busyFor`, so nothing else runs meanwhile. */
function keepBusy(): void {
  const end = performance.now() + busyFor;
  while (performance.now() < end) {
    // The loop catches up only once this returns.
  }
}

/** The status that `app` answers `/v1/quick` with. */
async function quickStatus(app: App): Promise<number> {
  const { statusCode } = await app.inject({ method: 'GET', url: '/v1/quick' });
  return statusCode;
}

describe('the limit on load', () => {
  it('refuses requests until the event loop catches up', async () => {
    await using app = await buildBusyApp(shortLimit);
    const slow = await app.inject({ method: 'GET', url: '/v1/slow' });
    expect(slow.statusCode).toBe(HttpStatus.OK);
    expect(slow.json()).toStrictEqual({
      behindIt: HttpStatus.SERVICE_UNAVAILABLE,
    });
    await catchUp();
    await expect(quickStatus(app)).resolves.toBe(HttpStatus.OK);
  });

  it('refuses nothing while the event loop is busy for less', async () => {
    await using app = await buildBusyApp(longLimit);
    const slow = await app.inject({ method: 'GET', url: '/v1/slow' });
    expect(slow.json()).toStrictEqual({ behindIt: HttpStatus.OK });
  });

  it("doesn't count the time before the first request", async () => {
    await using app = await buildBusyApp(shortLimit);
    await app.ready();
    keepBusy();
    await expect(quickStatus(app)).resolves.toBe(HttpStatus.OK);
  });
});
