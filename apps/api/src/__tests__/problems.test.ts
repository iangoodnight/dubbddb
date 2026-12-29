import { HttpStatus, problemSchema } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import type { App, AppOptions } from '../app.ts';
import { buildApp } from '../app.ts';
import { problemResponses } from '../openapi.ts';
import { ProblemError } from '../problems.ts';
import { overload } from '../testing/support.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));

afterAll(async () => {
  await Promise.all([database.destroy(), graph.close()]);
});

/** Builds the app with a route under test, runs `body`, and closes the app. */
async function withApp(
  addRoute: (app: App) => void,
  body: (app: App) => Promise<void>,
  overrides: Partial<AppOptions> = {},
): Promise<void> {
  const app = await buildApp({
    corsOrigins: [],
    database,
    graph,
    version: '0.0.0',
    ...overrides,
  });
  addRoute(app);
  try {
    await body(app);
  } finally {
    await app.close();
  }
}

const noRoute = (): void => undefined;

/** Adds `POST /v1/things`, which takes a thing with a name. */
function addThings(app: App): void {
  app.post(
    '/v1/things',
    {
      config: { access: 'public' },
      schema: { body: z.strictObject({ name: z.string() }) },
    },
    () => ({}),
  );
}

/** Sends `body`, JSON text, to `POST /v1/things`. */
async function sendThing(app: App, body: string) {
  return await app.inject({
    body,
    headers: { 'content-type': 'application/json' },
    method: 'POST',
    url: '/v1/things',
  });
}

describe('problem details', () => {
  it('answer a request that no route matches', async () => {
    await withApp(noRoute, async (app) => {
      const response = await app.inject({
        method: 'GET',
        url: '/v1/nowhere?token=secret',
      });
      expect(response.statusCode).toBe(HttpStatus.NOT_FOUND);
      expect(response.headers['content-type']).toMatch(
        /^application\/problem\+json/v,
      );
      const { instance, ...problem } = problemSchema.parse(response.json());
      expect(instance).toMatch(/^urn:uuid:/v);
      expect(problem).toStrictEqual({
        code: 'not_found',
        detail: 'No route matches GET /v1/nowhere.',
        status: HttpStatus.NOT_FOUND,
        title: 'Not found',
        type: '/problems/not-found',
      });
    });
  });

  it('answer a request that fails validation', async () => {
    await withApp(
      (app) => {
        app.get(
          '/v1/things/:id',
          {
            config: { access: 'public', cacheControl: 'no-store' },
            schema: { params: z.object({ id: z.uuid() }) },
          },
          () => ({}),
        );
      },
      async (app) => {
        const response = await app.inject({
          method: 'GET',
          url: '/v1/things/not-a-uuid',
        });
        expect(response.statusCode).toBe(HttpStatus.BAD_REQUEST);
        expect(problemSchema.parse(response.json())).toMatchObject({
          code: 'invalid_request',
          type: '/problems/invalid-request',
        });
      },
    );
  });

  it.each(['{"name":7}', '{}', '[]', 'null'])(
    'answer %s, a body that fails its schema',
    async (body) => {
      await withApp(addThings, async (app) => {
        const response = await sendThing(app, body);
        expect(response.statusCode).toBe(HttpStatus.UNPROCESSABLE_CONTENT);
        expect(problemSchema.parse(response.json())).toMatchObject({
          code: 'invalid_body',
          type: '/problems/invalid-body',
        });
      });
    },
  );

  it('answer a wrong path parameter as one, though a body came with it', async () => {
    await withApp(
      (app) => {
        app.put(
          '/v1/things/:id',
          {
            config: { access: 'public' },
            schema: {
              body: z.strictObject({ name: z.string() }),
              params: z.strictObject({ id: z.uuid() }),
            },
          },
          () => ({}),
        );
      },
      async (app) => {
        const response = await app.inject({
          body: { name: 'A name' },
          method: 'PUT',
          url: '/v1/things/not-a-uuid',
        });
        expect(response.statusCode).toBe(HttpStatus.BAD_REQUEST);
        expect(problemSchema.parse(response.json()).code).toBe(
          'invalid_request',
        );
      },
    );
  });

  it('answer a body that doesn’t parse', async () => {
    await withApp(addThings, async (app) => {
      const response = await sendThing(app, '{"name":');
      expect(response.statusCode).toBe(HttpStatus.BAD_REQUEST);
      expect(problemSchema.parse(response.json()).code).toBe('invalid_request');
    });
  });

  it('answer a body over the size limit, and name the limit', async () => {
    await withApp(
      (app) => {
        app.post(
          '/v1/things',
          {
            bodyLimit: 16,
            config: { access: 'public' },
            schema: { body: z.strictObject({ name: z.string() }) },
          },
          () => ({}),
        );
      },
      async (app) => {
        const response = await sendThing(app, '{"name":"A long name"}');
        expect(response.statusCode).toBe(HttpStatus.CONTENT_TOO_LARGE);
        expect(problemSchema.parse(response.json())).toMatchObject({
          code: 'content_too_large',
          detail: 'The body is over the limit of 16 bytes.',
          type: '/problems/content-too-large',
        });
      },
    );
  });

  it('answer a request without the body its route takes', async () => {
    await withApp(addThings, async (app) => {
      const response = await app.inject({ method: 'POST', url: '/v1/things' });
      expect(response.statusCode).toBe(HttpStatus.BAD_REQUEST);
      expect(problemSchema.parse(response.json())).toMatchObject({
        code: 'invalid_request',
        detail: 'The request has no body.',
      });
    });
  });

  it('match the problem responses that routes document', async () => {
    await withApp(
      (app) => {
        app.get(
          '/v1/things/:id',
          {
            config: { access: 'public', cacheControl: 'no-store' },
            schema: {
              params: z.object({ id: z.uuid() }),
              response: { ...problemResponses },
            },
          },
          () => {
            throw new Error('Something unexpected.');
          },
        );
      },
      async (app) => {
        const invalid = await app.inject({
          method: 'GET',
          url: '/v1/things/not-a-uuid',
        });
        const failed = await app.inject({
          method: 'GET',
          url: `/v1/things/${randomUUID()}`,
        });
        expect(invalid.statusCode).toBe(HttpStatus.BAD_REQUEST);
        expect(problemSchema.parse(invalid.json()).code).toBe(
          'invalid_request',
        );
        expect(failed.statusCode).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
        expect(problemSchema.parse(failed.json()).code).toBe('internal_error');
      },
    );
  });

  it('answer a request with the problem that its route throws', async () => {
    await withApp(
      (app) => {
        app.get(
          '/v1/things/:id',
          { config: { access: 'public', cacheControl: 'no-store' } },
          () => {
            throw new ProblemError('not_found', 'No thing has that id.');
          },
        );
      },
      async (app) => {
        const response = await app.inject({
          method: 'GET',
          url: `/v1/things/${randomUUID()}`,
        });
        expect(response.statusCode).toBe(HttpStatus.NOT_FOUND);
        expect(problemSchema.parse(response.json())).toMatchObject({
          code: 'not_found',
          detail: 'No thing has that id.',
        });
      },
    );
  });

  it('keep the message of an unexpected error out of the response', async () => {
    await withApp(
      (app) => {
        app.get(
          '/v1/broken',
          { config: { access: 'public', cacheControl: 'no-store' } },
          () => {
            throw new Error('postgresql://user:password@db.internal');
          },
        );
      },
      async (app) => {
        const response = await app.inject({ method: 'GET', url: '/v1/broken' });
        expect(response.statusCode).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
        expect(response.body).not.toContain('password');
        expect(problemSchema.parse(response.json())).toMatchObject({
          code: 'internal_error',
        });
      },
    );
  });

  it('answer a client over its rate limit', async () => {
    await withApp(
      (app) => {
        app.get(
          '/v1/counted',
          { config: { access: 'public', cacheControl: 'no-store' } },
          () => ({}),
        );
      },
      async (app) => {
        const first = await app.inject({ method: 'GET', url: '/v1/counted' });
        const second = await app.inject({ method: 'GET', url: '/v1/counted' });
        expect(first.statusCode).toBe(HttpStatus.OK);
        expect(second.statusCode).toBe(HttpStatus.TOO_MANY_REQUESTS);
        expect(second.headers['retry-after']).toBeDefined();
        expect(problemSchema.parse(second.json())).toMatchObject({
          code: 'rate_limited',
        });
      },
      { rateLimit: { max: 1, timeWindow: 60_000 } },
    );
  });

  it('answer while the API sheds load', async () => {
    await withApp(
      noRoute,
      async (app) => {
        const response = await app.inject({
          method: 'GET',
          url: `/v1/people/${randomUUID()}`,
        });
        expect(response.statusCode).toBe(HttpStatus.SERVICE_UNAVAILABLE);
        expect(response.headers['content-type']).toMatch(
          /^application\/problem\+json/v,
        );
        expect(response.headers['retry-after']).toBe('10');
        expect(problemSchema.parse(response.json())).toMatchObject({
          code: 'unavailable',
          status: HttpStatus.SERVICE_UNAVAILABLE,
        });
      },
      { shedLoadAfter: overload },
    );
  });
});
