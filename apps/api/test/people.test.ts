import { HttpStatus, personSchema, problemSchema } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { buildApp } from '../src/app.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));
const app = await buildApp({
  corsOrigins: [],
  database,
  graph,
  version: '0.0.0',
});

// A fictional person, with aliases inserted out of the order the API sends
// them in.
const { id: personId } = await database
  .insertInto('person')
  .values({ name: 'Sora Fujinami', nameLanguage: 'ja-Latn' })
  .returning('id')
  .executeTakeFirstOrThrow();
await database
  .insertInto('personAlias')
  .values([
    { kind: 'stage', language: 'en', name: 'Sky Fuji', personId },
    { kind: 'romanized', language: 'ja-Latn', name: 'Sora Huzinami', personId },
    { kind: 'native', language: 'ja', name: '藤波空', personId },
  ])
  .execute();

afterAll(async () => {
  await app.close();
  await database.deleteFrom('person').where('id', '=', personId).execute();
  await Promise.all([database.destroy(), graph.close()]);
});

describe('GET /v1/people/{id}', () => {
  it('reads a person, with their aliases in the catalog order', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/v1/people/${personId}`,
    });
    expect(response.statusCode).toBe(HttpStatus.OK);
    expect(personSchema.parse(response.json())).toStrictEqual({
      aliases: [
        { kind: 'native', language: 'ja', name: '藤波空' },
        { kind: 'romanized', language: 'ja-Latn', name: 'Sora Huzinami' },
        { kind: 'stage', language: 'en', name: 'Sky Fuji' },
      ],
      id: personId,
      name: 'Sora Fujinami',
      nameLanguage: 'ja-Latn',
    });
  });

  it('lets clients and CDNs keep the answer, and revalidate it', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/v1/people/${personId}`,
    });
    expect(response.headers['cache-control']).toBe('public, max-age=300');
    expect(response.headers.etag).toMatch(/^"[\w\-]+"$/v);
  });

  it('answers 404 for an id the catalog has no person with', async () => {
    const id = randomUUID();
    const response = await app.inject({
      method: 'GET',
      url: `/v1/people/${id}`,
    });
    expect(response.statusCode).toBe(HttpStatus.NOT_FOUND);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(problemSchema.parse(response.json())).toMatchObject({
      code: 'not_found',
      detail: `The catalog has no person with the id ${id}.`,
    });
  });

  it('answers 400 for an id that is not a UUID', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/people/sora-fujinami',
    });
    expect(response.statusCode).toBe(HttpStatus.BAD_REQUEST);
    expect(problemSchema.parse(response.json())).toMatchObject({
      code: 'invalid_request',
    });
  });
});
