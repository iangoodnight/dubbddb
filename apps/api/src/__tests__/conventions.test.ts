import { HttpStatus, problemSchema } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import { buildApp } from '../app.ts';
import { mergePatchMediaType } from '../conventions.ts';
import { jsonMediaType } from '../openapi.ts';
import type { AppWithAccounts } from '../testing/accounts.ts';
import { buildAppWithAccounts, webOrigin } from '../testing/accounts.ts';
import { healthCheckTimeout, operationKeys } from '../testing/support.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));
const fixedCacheControl = 'public, max-age=60';
// With accounts, so the tests walk every route the API serves, and with the
// routes only these tests use, added before the route table below is read.
const accounts = withTestRoutes(
  await buildAppWithAccounts({ database, graph, healthCheckTimeout }),
);
const { app } = accounts;

afterAll(async () => {
  await accounts[Symbol.asyncDispose]();
  await Promise.all([database.destroy(), graph.close()]);
});

const everyMethod = [
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
] as const;

/** The strong ETag of `GET /v1/fixed`. */
async function fixedTag(): Promise<string> {
  const response = await app.inject({ method: 'GET', url: '/v1/fixed' });
  const { etag } = response.headers;
  if (typeof etag !== 'string') {
    throw new TypeError('GET /v1/fixed sent no ETag.');
  }
  return etag;
}

/** A path that `pattern` matches, with every parameter filled in. */
function pathFor(pattern: string): string {
  return pattern.replaceAll(/:\w+/gv, '00000000-0000-0000-0000-000000000000');
}

/**
 * `built` with the routes that exist only for these tests: a public read whose
 * body never changes, for the ETag tests, and a resource to read and patch,
 * with a member that `null` can't clear and one it can.
 */
function withTestRoutes(built: AppWithAccounts): AppWithAccounts {
  built.app.get(
    '/v1/fixed',
    { config: { access: 'public', cacheControl: fixedCacheControl } },
    () => ({
      isFixed: true,
    }),
  );
  built.app.get(
    '/v1/patchable',
    { config: { access: 'public', cacheControl: 'no-store' } },
    () => ({}),
  );
  built.app.patch(
    '/v1/patchable',
    {
      config: { access: 'public' },
      schema: {
        body: z.strictObject({
          name: z.string().optional(),
          note: z.string().nullable().optional(),
        }),
      },
    },
    (request) => request.body,
  );
  return built;
}

describe('every route', () => {
  const routes = [...app.routeTable()];

  it('is in the route table, health included', () => {
    expect(routes.map(([pattern]) => pattern)).toContain('/health');
  });

  it.each(routes)('%s answers OPTIONS with Allow', async (pattern, allowed) => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: pathFor(pattern),
    });
    expect(response.statusCode).toBe(HttpStatus.NO_CONTENT);
    expect(response.headers.allow).toBe(allowed.join(', '));
    expect(response.body).toBe('');
  });

  it.each(routes)(
    '%s answers other methods with 405 and Allow',
    async (pattern, allowed) => {
      // HEAD's answer has no body, so a path without GET has a test below.
      const refused = everyMethod.filter(
        (method) => !allowed.includes(method) && method !== 'HEAD',
      );
      await Promise.all(
        refused.map(async (method) => {
          const response = await app.inject({ method, url: pathFor(pattern) });
          expect(response.statusCode).toBe(HttpStatus.METHOD_NOT_ALLOWED);
          expect(response.headers.allow).toBe(allowed.join(', '));
          expect(problemSchema.parse(response.json())).toMatchObject({
            code: 'method_not_allowed',
          });
        }),
      );
    },
  );

  it.each(routes.filter(([, allowed]) => !allowed.includes('GET')))(
    '%s answers HEAD with 405 and Allow, without a body',
    async (pattern, allowed) => {
      const response = await app.inject({
        method: 'HEAD',
        url: pathFor(pattern),
      });
      expect(response.statusCode).toBe(HttpStatus.METHOD_NOT_ALLOWED);
      expect(response.headers.allow).toBe(allowed.join(', '));
      expect(response.body).toBe('');
    },
  );

  it.each(routes.filter(([, allowed]) => allowed.includes('GET')))(
    '%s answers HEAD as it answers GET, without the body',
    async (pattern) => {
      const get = await app.inject({ method: 'GET', url: pathFor(pattern) });
      const head = await app.inject({ method: 'HEAD', url: pathFor(pattern) });
      expect(head.statusCode).toBe(get.statusCode);
      expect(head.headers.etag).toBe(get.headers.etag);
      expect(head.body).toBe('');
    },
  );

  it.each(routes.filter(([, allowed]) => allowed.includes('PATCH')))(
    '%s takes a merge patch alone in the OpenAPI document',
    async (url) => {
      await app.ready();
      const document = app.swagger();
      const content = [
        ...operationKeys({ method: 'PATCH', url }),
        'requestBody',
        'content',
      ];
      expect(document).toHaveProperty([...content, mergePatchMediaType]);
      expect(document).not.toHaveProperty([...content, jsonMediaType]);
    },
  );
});

describe('a cross-origin preflight', () => {
  it('learns the methods and headers a page from the web app may use', async () => {
    const response = await app.inject({
      headers: {
        'access-control-request-headers': 'if-none-match',
        'access-control-request-method': 'GET',
        origin: webOrigin,
      },
      method: 'OPTIONS',
      url: '/health',
    });
    expect(response.statusCode).toBe(HttpStatus.NO_CONTENT);
    expect(response.headers).toMatchObject({
      'access-control-allow-headers':
        'Content-Type, If-Match, If-None-Match, X-CSRF-Token',
      'access-control-allow-methods': 'GET, HEAD, OPTIONS',
      'access-control-allow-origin': webOrigin,
      'access-control-max-age': '600',
    });
  });

  it('grants nothing to a page from another origin', async () => {
    const response = await app.inject({
      headers: {
        'access-control-request-method': 'GET',
        origin: 'https://elsewhere.example',
      },
      method: 'OPTIONS',
      url: '/health',
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers['access-control-allow-methods']).toBeUndefined();
  });
});

describe('OPTIONS for a path no route matches', () => {
  it('is a not_found problem', async () => {
    const response = await app.inject({
      method: 'OPTIONS',
      url: '/v1/nowhere',
    });
    expect(response.statusCode).toBe(HttpStatus.NOT_FOUND);
    expect(problemSchema.parse(response.json())).toMatchObject({
      code: 'not_found',
    });
  });
});

describe('ETags', () => {
  it('are strong, and hashed from the body', async () => {
    const tag = await fixedTag();
    expect(tag).toMatch(/^"[\w\-]{43}"$/v);
    await expect(fixedTag()).resolves.toBe(tag);
  });

  it.each([
    ['the same tag', (tag: string) => tag],
    ['its weak form', (tag: string) => `W/${tag}`],
    ['a list that holds it', (tag: string) => `"other", ${tag}`],
    ['*', () => '*'],
  ])('answer If-None-Match with %s with 304', async (_case, header) => {
    const tag = await fixedTag();
    const response = await app.inject({
      headers: { 'if-none-match': header(tag) },
      method: 'GET',
      url: '/v1/fixed',
    });
    expect(response.statusCode).toBe(HttpStatus.NOT_MODIFIED);
    expect(response.body).toBe('');
    expect(response.headers.etag).toBe(tag);
    expect(response.headers['cache-control']).toBe(fixedCacheControl);
    expect(response.headers['content-type']).toBeUndefined();
  });

  it('answer an If-None-Match that names another tag in full', async () => {
    const response = await app.inject({
      headers: { 'if-none-match': '"something-else"' },
      method: 'GET',
      url: '/v1/fixed',
    });
    expect(response.statusCode).toBe(HttpStatus.OK);
  });

  it('stay off errors, which are never stored', async () => {
    const response = await app.inject({ method: 'GET', url: '/v1/nowhere' });
    expect(response.headers.etag).toBeUndefined();
    expect(response.headers['cache-control']).toBe('no-store');
  });
});

describe('a GET route', () => {
  it('needs a cacheControl', async () => {
    await using fresh = await buildApp({
      corsOrigins: [],
      database,
      graph,
      version: '0.0.0',
    });
    expect(() =>
      fresh.get('/v1/uncached', { config: { access: 'public' } }, () => ({})),
    ).toThrow(/cacheControl/v);
  });
});

describe('a PATCH route', () => {
  it('needs an object schema for its body', async () => {
    await using fresh = await buildApp({
      corsOrigins: [],
      database,
      graph,
      version: '0.0.0',
    });
    expect(() =>
      fresh.patch(
        '/v1/unschemed',
        { config: { access: 'public' } },
        () => ({}),
      ),
    ).toThrow(/object schema/v);
  });
});

/** Sends `patch`, JSON text, to the resource as a JSON Merge Patch. */
async function sendPatch(patch: string) {
  return await app.inject({
    body: patch,
    headers: { 'content-type': 'application/merge-patch+json' },
    method: 'PATCH',
    url: '/v1/patchable',
  });
}

describe('Accept-Patch', () => {
  it('names the merge patch on OPTIONS for a path that takes PATCH', async () => {
    const patchable = await app.inject({
      method: 'OPTIONS',
      url: '/v1/patchable',
    });
    const fixed = await app.inject({ method: 'OPTIONS', url: '/v1/fixed' });
    expect(patchable.headers['accept-patch']).toBe(
      'application/merge-patch+json',
    );
    expect(fixed.headers['accept-patch']).toBeUndefined();
  });

  it('names it on the 415 for a patch of another type', async () => {
    const response = await app.inject({
      body: '{}',
      headers: { 'content-type': 'application/json' },
      method: 'PATCH',
      url: '/v1/patchable',
    });
    expect(response.statusCode).toBe(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    expect(response.headers['accept-patch']).toBe(
      'application/merge-patch+json',
    );
  });
});

describe('a merge patch', () => {
  it.each([
    '{"title":"A member it lacks"}',
    '{"name":null}',
    '[{"name":"A name"}]',
    '"A name"',
    'null',
  ])('%s is refused with invalid_patch', async (patch) => {
    const response = await sendPatch(patch);
    expect(response.statusCode).toBe(HttpStatus.UNPROCESSABLE_CONTENT);
    expect(problemSchema.parse(response.json()).code).toBe('invalid_patch');
  });

  it('with a value that fails its schema is refused with invalid_body', async () => {
    const response = await sendPatch('{"name":7}');
    expect(response.statusCode).toBe(HttpStatus.UNPROCESSABLE_CONTENT);
    expect(problemSchema.parse(response.json()).code).toBe('invalid_body');
  });

  it.each(['{}', '{"note":null}', '{"name":"A name"}'])(
    '%s applies',
    async (patch) => {
      const response = await sendPatch(patch);
      expect(response.statusCode).toBe(HttpStatus.OK);
    },
  );
});
