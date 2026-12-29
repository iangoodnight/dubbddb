import { HttpStatus, problemSchema } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { buildApp } from '../app.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));
const webOrigin = 'http://localhost:5173';
const app = await buildApp({
  corsOrigins: [webOrigin],
  database,
  graph,
  version: '0.0.0',
});

afterAll(async () => {
  await app.close();
  await Promise.all([database.destroy(), graph.close()]);
});

describe('buildApp', () => {
  it('lets pages from the web app read responses', async () => {
    const response = await app.inject({
      headers: { origin: webOrigin },
      method: 'GET',
      url: '/health',
    });
    expect(response.headers['access-control-allow-origin']).toBe(webOrigin);
  });

  it("doesn't let pages from other origins read responses", async () => {
    const response = await app.inject({
      headers: { origin: 'https://elsewhere.example' },
      method: 'GET',
      url: '/health',
    });
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('sends security headers', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.headers['x-content-type-options']).toBe('nosniff');
  });

  it('gives each request a UUID', async () => {
    const response = await app.inject({ method: 'GET', url: '/nowhere' });
    expect(problemSchema.parse(response.json()).instance).toMatch(
      /^urn:uuid:[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/v,
    );
  });
});

describe('buildApp while it shuts down', () => {
  it('answers a request as usual, then closes its connection', async () => {
    const closing = await buildApp({
      corsOrigins: [],
      database,
      graph,
      version: '0.0.0',
    });
    closing.get(
      '/v1/things',
      { config: { access: 'public', cacheControl: 'no-store' } },
      () => ({}),
    );
    const answers: Response[] = [];
    // Fastify runs this once it's closing, before it stops listening.
    closing.addHook('preClose', async () => {
      answers.push(await fetch(`${closing.listeningOrigin}/v1/things`));
    });
    await closing.listen({ host: '127.0.0.1', port: 0 });
    await closing.close();
    const [answer] = answers;
    expect(answer?.status).toBe(HttpStatus.OK);
    expect(answer?.headers.get('connection')).toBe('close');
  });
});

describe('buildApp with noindex', () => {
  it('asks search engines not to index any response', async () => {
    await using hidden = await buildApp({
      corsOrigins: [],
      database,
      graph,
      noindex: true,
      version: '0.0.0',
    });
    const [health, missing] = await Promise.all([
      hidden.inject({ method: 'GET', url: '/health' }),
      hidden.inject({ method: 'GET', url: '/nowhere' }),
    ]);
    expect(health.headers['x-robots-tag']).toBe('noindex');
    expect(missing.headers['x-robots-tag']).toBe('noindex');
  });

  it("doesn't by default", async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.headers['x-robots-tag']).toBeUndefined();
  });
});
