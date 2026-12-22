import { HttpStatus, problemSchema } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import underPressure from '@fastify/under-pressure';
import Fastify from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { z } from 'zod';

import type { App, AppOptions } from '../app.ts';
import { buildApp } from '../app.ts';
import { problemResponses } from '../openapi.ts';
import { handlePressure } from '../problems.ts';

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

/** An external health check that has already failed. */
const failedCheck = Promise.resolve(false);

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
    const app = Fastify({ genReqId: () => randomUUID() });
    await app.register(underPressure, {
      // A failing external check puts the app under pressure at once.
      healthCheck: async () => await failedCheck,
      healthCheckInterval: 60_000,
      pressureHandler: handlePressure,
    });
    app.get('/v1/busy', () => ({}));
    try {
      const response = await app.inject({ method: 'GET', url: '/v1/busy' });
      expect(response.statusCode).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(response.headers['content-type']).toMatch(
        /^application\/problem\+json/v,
      );
      expect(response.headers['retry-after']).toBe('10');
      expect(problemSchema.parse(response.json())).toMatchObject({
        code: 'unavailable',
      });
    } finally {
      await app.close();
    }
  });
});
