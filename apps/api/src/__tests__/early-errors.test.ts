import type { Problem } from '@dubbddb/contracts';
import { HttpStatus, problemSchema } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import type { Socket } from 'node:net';
import { connect } from 'node:net';
import { text } from 'node:stream/consumers';
import { afterAll, describe, expect, inject, it, vi } from 'vitest';

import { buildApp } from '../app.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));
const app = await buildApp({
  corsOrigins: [],
  database,
  graph,
  version: '0.0.0',
});

// Over a real connection, since `app.inject` skips Node's HTTP parser.
const origin = await app.listen({ host: '127.0.0.1', port: 0 });

afterAll(async () => {
  await app.close();
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * What a request's URL and headers have to stay under together, in bytes, as
 * docs/conventions/http-api.md states it.
 */
const headLimit = 16_384;

/** The limit of a split at a separator that comes once. */
const pair = 2;

/** Opens a connection to the API, for what an HTTP client wouldn't send. */
function open(): Socket {
  const { hostname, port } = new URL(origin);
  return connect(Number(port), hostname);
}

/** Opens a connection to the API, and returns both of its ends. */
async function openBothEnds(): Promise<{
  readonly client: Socket;
  readonly server: Socket;
}> {
  const connected = Promise.withResolvers<Socket>();
  app.server.once('connection', connected.resolve);
  const client = open();
  return { client, server: await connected.promise };
}

/** The problem that `response` holds, once it's one that nothing may store. */
async function problemIn(response: Response): Promise<Problem> {
  expect(response.headers.get('content-type')).toBe(
    'application/problem+json; charset=utf-8',
  );
  expect(response.headers.get('cache-control')).toBe('no-store');
  return problemSchema.parse(await response.json());
}

/** A `GET` of `path`, as it goes over the wire, with `fields` after its Host. */
function requestFor(path: string, ...fields: readonly string[]): string {
  return [`GET ${path} HTTP/1.1`, 'Host: localhost', ...fields, '', ''].join(
    '\r\n',
  );
}

/**
 * A `GET` of a person by an id so long that the URL and headers take `size`
 * bytes, as Node counts them: the URL, and each header's name and value.
 */
function requestOfSize(size: number): string {
  const path = '/v1/people/';
  const { length } = `${path}HostlocalhostConnectionclose`;
  return requestFor(`${path}${'a'.repeat(size - length)}`, 'Connection: close');
}

/** The one response on `connection`, read until the API closes it. */
async function responseOn(connection: Socket): Promise<Response> {
  const message = await text(connection);
  const [head = '', body = ''] = message.split('\r\n\r\n', pair);
  const [statusLine = '', ...fields] = head.split('\r\n');
  const response = new Response(body, {
    headers: fields.map((field): [string, string] => {
      const [name = '', value = ''] = field.split(': ', pair);
      return [name, value];
    }),
    status: Number(statusLine.split(' ', pair)[1]),
  });
  expect(response.headers.get('connection')).toBe('close');
  expect(response.headers.get('content-length')).toBe(
    String(Buffer.byteLength(body)),
  );
  return response;
}

/** Sends `request` just as it's written, and reads the response. */
async function send(request: string): Promise<Response> {
  const connection = open();
  connection.write(request);
  return await responseOn(connection);
}

describe('a request that Node can’t read', () => {
  it.each([
    {
      code: 'headers_too_large',
      name: 'headers that reach the limit',
      reason: 'HPE_HEADER_OVERFLOW',
      request: requestFor('/health', `Cookie: ${'a'.repeat(headLimit)}`),
      status: HttpStatus.REQUEST_HEADER_FIELDS_TOO_LARGE,
    },
    {
      code: 'headers_too_large',
      name: 'a URL that reaches the limit',
      reason: 'HPE_HEADER_OVERFLOW',
      request: requestFor(`/${'a'.repeat(headLimit)}`),
      status: HttpStatus.REQUEST_HEADER_FIELDS_TOO_LARGE,
    },
    {
      code: 'invalid_request',
      name: 'a line that isn’t HTTP',
      reason: 'HPE_INVALID_METHOD',
      request: 'not HTTP\r\n\r\n',
      status: HttpStatus.BAD_REQUEST,
    },
    {
      code: 'invalid_request',
      name: 'a method that Node doesn’t know',
      reason: 'HPE_INVALID_METHOD',
      request: 'BREW /health HTTP/1.1\r\nHost: localhost\r\n\r\n',
      status: HttpStatus.BAD_REQUEST,
    },
  ])(
    'gets $code for $name, and leads to its line in the logs',
    async ({ code, reason, request, status }) => {
      const info = vi.spyOn(app.log, 'info');
      const response = await send(request);
      const problem = await problemIn(response);
      expect(response.status).toBe(status);
      expect(problem).toMatchObject({ code, status });
      // Nothing of what the client sent, which can hold its session.
      expect(info).toHaveBeenCalledExactlyOnceWith(
        { code: reason, reqId: problem.instance?.replace('urn:uuid:', '') },
        "The request couldn't be read.",
      );
    },
  );

  // Node gives up after a minute, so this does it in Node's place.
  it('gets request_timeout once Node stops waiting for the rest', async () => {
    const { client, server } = await openBothEnds();
    client.write('GET /health HTTP/1.1\r\n');
    await vi.waitUntil(() => server.bytesRead > 0);
    app.server.emit(
      'clientError',
      Object.assign(new Error('Request timeout'), {
        code: 'ERR_HTTP_REQUEST_TIMEOUT',
      }),
      server,
    );
    const response = await responseOn(client);
    expect(response.status).toBe(HttpStatus.REQUEST_TIMEOUT);
    await expect(problemIn(response)).resolves.toMatchObject({
      code: 'request_timeout',
    });
  });

  it('gets nothing, and leaves no log line, once its client has gone', async () => {
    const info = vi.spyOn(app.log, 'info');
    const { client, server } = await openBothEnds();
    client.resetAndDestroy();
    await vi.waitUntil(() => server.closed);
    expect(server.bytesWritten).toBe(0);
    expect(info).not.toHaveBeenCalled();
  });
});

describe('a long id', () => {
  it('is left for its route to refuse, up to the limit', async () => {
    const response = await send(requestOfSize(headLimit - 1));
    expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    await expect(problemIn(response)).resolves.toMatchObject({
      code: 'invalid_request',
    });
  });

  it('gets headers_too_large at the limit, which the detail names', async () => {
    const response = await send(requestOfSize(headLimit));
    expect(response.status).toBe(HttpStatus.REQUEST_HEADER_FIELDS_TOO_LARGE);
    await expect(problemIn(response)).resolves.toMatchObject({
      code: 'headers_too_large',
      detail: 'The URL and headers have to stay under 16384 bytes.',
    });
  });
});

describe('a path that doesn’t decode', () => {
  it('gets invalid_request, which leaves out the query', async () => {
    const response = await send(requestFor('/v1/people/%zz?token=secret'));
    expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    await expect(problemIn(response)).resolves.toMatchObject({
      code: 'invalid_request',
      detail: "The path /v1/people/%zz can't be parsed.",
    });
  });
});
