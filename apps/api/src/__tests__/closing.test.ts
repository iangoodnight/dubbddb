import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { once } from 'node:events';
import type { Socket } from 'node:net';
import { connect } from 'node:net';
import { text } from 'node:stream/consumers';
import { setTimeout as delay } from 'node:timers/promises';
import { afterAll, describe, expect, inject, it, vi } from 'vitest';

import type { App } from '../app.ts';
import { buildApp } from '../app.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));

afterAll(async () => {
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * How long requests in flight have to finish, in milliseconds: a limit that a
 * test waits out, with a time by which it has passed, and one that no test
 * reaches.
 */
const shortLimit = 100;
const pastShortLimit = 200;
const longLimit = 60_000;

/** The request that `startRequest` sends, up to its body, and that body. */
const requestHead = [
  'POST /v1/nowhere HTTP/1.1',
  'Host: localhost',
  'Content-Type: application/json',
  'Content-Length: 2',
  '',
  '',
].join('\r\n');
const requestBody = '{}';

/** Builds an app whose requests have `finishWithin` milliseconds to finish. */
async function buildAppWithLimit(finishWithin: number): Promise<App> {
  return await buildApp({
    corsOrigins: [],
    database,
    finishWithin,
    graph,
    version: '0.0.0',
  });
}

/**
 * Has `app` listen, and sends it a request without its body, so the request is
 * in flight until the body comes. The connection that this returns stays open
 * until the app closes it.
 */
async function startRequest(app: App): Promise<Socket> {
  const { hostname, port } = new URL(
    await app.listen({ host: '127.0.0.1', port: 0 }),
  );
  const arrival = once(app.server, 'request');
  const connection = connect(Number(port), hostname);
  connection.write(requestHead);
  await arrival;
  return connection;
}

describe('closing the app', () => {
  it('leaves connections open until it starts', async () => {
    await using app = await buildAppWithLimit(longLimit);
    const { headers } = await app.inject({ method: 'GET', url: '/v1/nowhere' });
    expect(headers.connection).toBe('keep-alive');
  });

  it('ends a connection with the answer to its request', async () => {
    const app = await buildAppWithLimit(longLimit);
    const connection = await startRequest(app);
    const closing = app.close();
    // From here on, the server has closed the connections that were idle.
    await vi.waitUntil(() => !app.server.listening);
    connection.write(requestBody);
    await expect(text(connection)).resolves.toMatch(
      /^http\/1\.1 404 .+\r\nconnection: close\r\n.+\}$/isv,
    );
    await expect(closing).resolves.toBeUndefined();
  });

  it('closes a connection whose request never arrives whole', async () => {
    const app = await buildAppWithLimit(shortLimit);
    const warn = vi.spyOn(app.log, 'warn');
    const connection = await startRequest(app);
    await expect(app.close()).resolves.toBeUndefined();
    await expect(text(connection)).resolves.toBe('');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      { finishWithin: shortLimit },
      'Closing the connections that are still open.',
    );
  });

  it('warns of nothing when no connection is left at the limit', async () => {
    const app = await buildAppWithLimit(shortLimit);
    const warn = vi.spyOn(app.log, 'warn');
    await app.close();
    await delay(pastShortLimit);
    expect(warn).not.toHaveBeenCalled();
  });
});
