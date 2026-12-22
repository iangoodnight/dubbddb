import {
  healthReportSchema,
  HttpStatus,
  problemSchema,
} from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import underPressure from '@fastify/under-pressure';
import Fastify from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import type { AppOptions } from '../app.ts';
import { buildApp } from '../app.ts';
import { healthRoute } from '../health.ts';
import { handleError, handlePressure } from '../problems.ts';
import { healthCheckTimeout } from '../testing/support.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));
// Nothing listens on port 9, so connecting to either fails.
const unreachableDatabase = createDatabase(
  'postgresql://nobody:nothing@127.0.0.1:9/nowhere',
);
const unreachableGraph = createGraph({
  password: 'nothing',
  url: 'bolt://127.0.0.1:9',
  username: 'nobody',
});

afterAll(async () => {
  await Promise.all([
    database.destroy(),
    graph.close(),
    unreachableDatabase.destroy(),
    unreachableGraph.close(),
  ]);
});

/** An external health check that has already failed. */
const failedCheck = Promise.resolve(false);

const options: AppOptions = {
  corsOrigins: [],
  database,
  graph,
  healthCheckTimeout,
  version: '1.2.3',
};

/** Sends `GET /health` to an app built with `overrides`. */
async function checkHealth(overrides: Partial<AppOptions> = {}) {
  await using app = await buildApp({ ...options, ...overrides });
  return await app.inject({ method: 'GET', url: '/health' });
}

describe('GET /health', () => {
  it('reports ok when both databases answer', async () => {
    const response = await checkHealth();
    expect(response.statusCode).toBe(HttpStatus.OK);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(healthReportSchema.parse(response.json())).toStrictEqual({
      databases: { neo4j: 'up', postgres: 'up' },
      status: 'ok',
      version: '1.2.3',
    });
  });

  it('reports the commit when the build knows it', async () => {
    const response = await checkHealth({ commit: 'abc1234' });
    expect(response.json()).toMatchObject({ commit: 'abc1234' });
  });

  it('reports 503 when Postgres is down', async () => {
    const response = await checkHealth({ database: unreachableDatabase });
    expect(response.statusCode).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(response.json()).toMatchObject({
      databases: { neo4j: 'up', postgres: 'down' },
      status: 'unavailable',
    });
  });

  it('reports 503 when Neo4j is down', async () => {
    const response = await checkHealth({ graph: unreachableGraph });
    expect(response.statusCode).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(response.json()).toMatchObject({
      databases: { neo4j: 'down', postgres: 'up' },
      status: 'unavailable',
    });
  });

  it('answers with problem details while the API sheds load', async () => {
    const app = Fastify({
      genReqId: () => randomUUID(),
    }).withTypeProvider<ZodTypeProvider>();
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.setErrorHandler(handleError);
    await app.register(underPressure, {
      // A failing external check puts the app under pressure at once.
      healthCheck: async () => await failedCheck,
      healthCheckInterval: 60_000,
      pressureHandler: handlePressure,
    });
    healthRoute(app, {
      answerWithin: healthCheckTimeout,
      database,
      graph,
      version: options.version,
    });
    try {
      const response = await app.inject({ method: 'GET', url: '/health' });
      expect(response.statusCode).toBe(HttpStatus.SERVICE_UNAVAILABLE);
      expect(response.headers['content-type']).toMatch(
        /^application\/problem\+json/v,
      );
      expect(problemSchema.parse(response.json())).toMatchObject({
        code: 'unavailable',
      });
    } finally {
      await app.close();
    }
  });
});
