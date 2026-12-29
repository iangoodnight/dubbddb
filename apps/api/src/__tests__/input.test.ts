import { HttpStatus, problemSchema } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { mergePatchMediaType } from '../conventions.ts';
import { jsonMediaType } from '../openapi.ts';
import { buildAppWithAccounts, webOrigin } from '../testing/accounts.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));

const accounts = await buildAppWithAccounts({ database, graph });
const { app } = accounts;

afterAll(async () => {
  await accounts[Symbol.asyncDispose]();
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * The session of an admin, whose role has every permission, so no route refuses
 * a request before it looks at what the request holds.
 */
const { cookie } = await accounts.signIn({ role: 'admin' });

/**
 * Every route, by its method and path pattern, and a path that matches it. HEAD
 * follows GET, and OPTIONS is answered for every path, so neither is listed.
 */
const routes = app
  .accessTable()
  .filter(({ method }) => method !== 'HEAD' && method !== 'OPTIONS')
  .map(({ access, method, url }) => ({
    access,
    method,
    path: url.replaceAll(':id', '00000000-0000-0000-0000-000000000000'),
    pattern: url,
  }));

const writes = routes.filter(({ method }) => method !== 'GET');

/** The routes that take an id, whose paths have one place for it. */
const routesWithIds = routes.filter(({ pattern }) => pattern.includes(':id'));

/**
 * The most bytes a body may hold, as docs/conventions/http-api.md states it.
 */
const bodyLimit = 1_048_576;

/**
 * What a request's URL and headers have to stay under together, in bytes, as
 * docs/conventions/http-api.md states it.
 */
const headLimit = 16_384;

/** Ids that aren't UUIDs: a short one, and one longer than any that arrives. */
const shortId = 'not-a-uuid';
const longId = 'a'.repeat(headLimit);

/**
 * Whether the route at `pattern` leaves what it's sent for Better Auth to check
 * (ADR 0016). The providers' callbacks are the API's own.
 */
function isBetterAuths(pattern: string): boolean {
  return pattern.startsWith('/auth/') && !pattern.startsWith('/auth/callback/');
}

/** JSON of `size` bytes: an object with one member, which no route defines. */
function jsonOfSize(size: number): string {
  const { length } = JSON.stringify({ unexpected: '' });
  return JSON.stringify({ unexpected: 'a'.repeat(size - length) });
}

/**
 * Sends a request as the admin, from a page of the web app, with `body`, JSON
 * text, when there is one.
 */
async function send({
  body,
  method,
  type = method === 'PATCH' ? mergePatchMediaType : jsonMediaType,
  url,
}: {
  readonly body?: string;
  readonly method: string;
  readonly type?: string;
  readonly url: string;
}) {
  return await app.inject({
    headers: {
      cookie,
      origin: webOrigin,
      ...(body !== undefined && { 'content-type': type }),
    },
    method,
    url,
    ...(body !== undefined && { body }),
  });
}

describe('an id that isn’t a UUID', () => {
  it.each(routesWithIds)(
    'is refused by $method $pattern alike, however long it is',
    async ({ method, pattern }) => {
      const [short, long] = await Promise.all([
        send({ method, url: pattern.replace(':id', () => shortId) }),
        send({ method, url: pattern.replace(':id', () => longId) }),
      ]);
      const { code, detail } = problemSchema.parse(short.json());
      expect(short.statusCode).toBe(HttpStatus.BAD_REQUEST);
      expect(code).toBe('invalid_request');
      expect(long.statusCode).toBe(HttpStatus.BAD_REQUEST);
      expect(long.json()).toMatchObject({ code, detail });
    },
  );

  it.each(routesWithIds.filter(({ access }) => access !== 'public'))(
    'is refused by $method $pattern only once there’s a session',
    async ({ method, pattern }) => {
      const answer = await app.inject({
        headers: { origin: webOrigin },
        method,
        url: pattern.replace(':id', () => longId),
      });
      expect(answer.statusCode).toBe(HttpStatus.UNAUTHORIZED);
    },
  );
});

describe('a query parameter that the route doesn’t define', () => {
  it.each(routes.filter(({ pattern }) => !isBetterAuths(pattern)))(
    'is refused by $method $pattern',
    async ({ method, path }) => {
      const answer = await send({ method, url: `${path}?unexpected=1` });
      const problem = problemSchema.parse(answer.json());
      expect(answer.statusCode).toBe(HttpStatus.BAD_REQUEST);
      expect(problem.code).toBe('invalid_request');
      expect(problem.detail).toContain('"unexpected"');
    },
  );

  it('is left to Better Auth on its routes', async () => {
    const answer = await send({
      method: 'GET',
      url: '/auth/get-session?disableRefresh=true&unexpected=1',
    });
    expect(answer.statusCode).toBe(HttpStatus.OK);
  });

  it.each([
    { method: 'OPTIONS', status: HttpStatus.NO_CONTENT, url: '/v1/accounts' },
    { method: 'POST', status: HttpStatus.METHOD_NOT_ALLOWED, url: '/health' },
    { method: 'GET', status: HttpStatus.NOT_FOUND, url: '/v1/nowhere' },
  ])(
    'changes nothing for $method $url, which no route answers',
    async ({ method, status, url }) => {
      const answer = await send({ method, url: `${url}?unexpected=1` });
      expect(answer.statusCode).toBe(status);
    },
  );
});

describe('a body that the route doesn’t define', () => {
  // The providers send back what they like, in a form that stays open
  // (RFC 6749, 4.1.2).
  it.each(
    writes
      .filter(({ pattern }) => !pattern.startsWith('/auth/'))
      .map((write) => ({
        ...write,
        code: write.method === 'PATCH' ? 'invalid_patch' : 'invalid_body',
      })),
  )(
    'is refused by $method $pattern with $code',
    async ({ code, method, path }) => {
      const answer = await send({
        body: '{"unexpected":true}',
        method,
        url: path,
      });
      const problem = problemSchema.parse(answer.json());
      expect(answer.statusCode).toBe(HttpStatus.UNPROCESSABLE_CONTENT);
      expect(problem.code).toBe(code);
      expect(problem.detail).toMatch(/takes no body|unexpected/v);
    },
  );
});

describe('a body over the size limit', () => {
  it.each([
    ...writes,
    // No route answers these, and the API reads their bodies all the same.
    { method: 'POST', path: '/v1/nowhere', pattern: '/v1/nowhere' },
    { method: 'POST', path: '/health', pattern: '/health' },
  ])('is refused by $method $pattern', async ({ method, path }) => {
    const answer = await send({
      body: jsonOfSize(bodyLimit + 1),
      method,
      url: path,
    });
    const problem = problemSchema.parse(answer.json());
    expect(answer.statusCode).toBe(HttpStatus.CONTENT_TOO_LARGE);
    expect(problem.code).toBe('content_too_large');
    expect(problem.detail).toContain(String(bodyLimit));
  });

  it.each(
    writes.filter(({ pattern }) => pattern.startsWith('/auth/callback/')),
  )('is refused by $method $pattern as a form', async ({ method, path }) => {
    const answer = await send({
      body: `code=${'a'.repeat(bodyLimit)}`,
      method,
      type: 'application/x-www-form-urlencoded',
      url: path,
    });
    expect(answer.statusCode).toBe(HttpStatus.CONTENT_TOO_LARGE);
    expect(answer.json()).toMatchObject({ code: 'content_too_large' });
  });

  // Read, and then refused for the member that no route defines.
  it.each(writes.filter(({ pattern }) => !pattern.startsWith('/auth/')))(
    'is read by $method $pattern when it’s at the limit',
    async ({ method, path }) => {
      const answer = await send({
        body: jsonOfSize(bodyLimit),
        method,
        url: path,
      });
      expect(answer.statusCode).toBe(HttpStatus.UNPROCESSABLE_CONTENT);
    },
  );
});

describe('a body of a type that the method doesn’t take', () => {
  it.each([
    ...writes.map((write) => ({ ...write, type: 'text/plain' })),
    ...writes
      .filter(({ method }) => method !== 'PATCH')
      .map((write) => ({ ...write, type: mergePatchMediaType })),
  ])(
    'is refused by $method $pattern when it’s $type',
    async ({ method, path, type }) => {
      const answer = await send({ body: '{}', method, type, url: path });
      expect(answer.statusCode).toBe(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
      expect(answer.json()).toMatchObject({ code: 'unsupported_media_type' });
    },
  );

  it('changes nothing for a method that the path doesn’t answer', async () => {
    const answer = await send({
      body: '{}',
      method: 'PATCH',
      type: jsonMediaType,
      url: '/health',
    });
    expect(answer.statusCode).toBe(HttpStatus.METHOD_NOT_ALLOWED);
  });
});
