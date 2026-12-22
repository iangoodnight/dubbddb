import {
  HttpStatus,
  neighborhoodSchema,
  personSchema,
  problemSchema,
} from '@dubbddb/contracts';
import { createDatabase, inOrder } from '@dubbddb/db';
import { createGraph, syncEntity } from '@dubbddb/graph';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { buildApp } from '../app.ts';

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

// Sora voices a character in a fictional dub. The rows reach the graph the way
// the worker copies them.
const credited = await database.transaction().execute(async (transaction) => {
  const { id: work } = await transaction
    .insertInto('work')
    .values({ medium: 'anime', title: 'Clockwork Harbor', titleLanguage: 'en' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: production } = await transaction
    .insertInto('production')
    .values({ language: 'en', name: 'Brightline English dub', workId: work })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: character } = await transaction
    .insertInto('character')
    .values({ name: 'Tobias Gearwright', nameLanguage: 'en' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: source } = await transaction
    .insertInto('source')
    .values({ title: 'Clockwork Harbor, end credits' })
    .returning('id')
    .executeTakeFirstOrThrow();
  const { id: credit } = await transaction
    .insertInto('credit')
    .values({
      characterId: character,
      personId,
      productionId: production,
      role: 'main',
    })
    .returning('id')
    .executeTakeFirstOrThrow();
  await transaction
    .insertInto('creditSource')
    .values({ creditId: credit, sourceId: source })
    .execute();
  return { character, credit, production, source, work };
});
// One job at a time, as the worker runs its graph queue.
await inOrder(
  [
    { entity: 'work', id: credited.work },
    { entity: 'production', id: credited.production },
    { entity: 'person', id: personId },
    { entity: 'character', id: credited.character },
    { entity: 'credit', id: credited.credit },
  ] as const,
  async (job) => {
    await syncEntity(database, graph, job);
  },
);

afterAll(async () => {
  await app.close();
  await graph.executeQuery(
    'match (node) where node.id in $ids detach delete node',
    { ids: [personId, ...Object.values(credited)] },
  );
  await database
    .deleteFrom('credit')
    .where('id', '=', credited.credit)
    .execute();
  await database
    .deleteFrom('source')
    .where('id', '=', credited.source)
    .execute();
  await database
    .deleteFrom('production')
    .where('id', '=', credited.production)
    .execute();
  await database.deleteFrom('work').where('id', '=', credited.work).execute();
  await database
    .deleteFrom('character')
    .where('id', '=', credited.character)
    .execute();
  await database.deleteFrom('person').where('id', '=', personId).execute();
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * Reads `url`, then reads it again with the ETag it got, as a client or a CDN
 * revalidating its copy would.
 */
async function revalidate(url: string) {
  const first = await app.inject({ method: 'GET', url });
  const { etag } = first.headers;
  if (typeof etag !== 'string') {
    throw new TypeError(`${url} sent no ETag.`);
  }
  const second = await app.inject({
    headers: { 'if-none-match': etag },
    method: 'GET',
    url,
  });
  return { first, second };
}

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
    const { first, second } = await revalidate(`/v1/people/${personId}`);
    expect(first.headers['cache-control']).toBe('public, max-age=300');
    expect(first.headers.etag).toMatch(/^"[\w\-]+"$/v);
    expect(second.statusCode).toBe(HttpStatus.NOT_MODIFIED);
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

describe('GET /v1/people/{id}/neighborhood', () => {
  it('reads the part of the graph around the person', async () => {
    const response = await app.inject({
      method: 'GET',
      url: `/v1/people/${personId}/neighborhood`,
    });
    expect(response.statusCode).toBe(HttpStatus.OK);
    const { edges, nodes } = neighborhoodSchema.parse(response.json());
    expect(new Set(nodes.map(({ key }) => key))).toStrictEqual(
      new Set([
        credited.character,
        credited.credit,
        credited.production,
        credited.work,
        personId,
      ]),
    );
    expect(nodes).toContainEqual({
      attributes: {
        kind: 'person',
        name: 'Sora Fujinami',
        nameLanguage: 'ja-Latn',
      },
      key: personId,
    });
    expect(new Set(edges.map(({ key }) => key))).toStrictEqual(
      new Set([
        `${credited.credit}:as`,
        `${credited.credit}:by`,
        `${credited.credit}:in`,
        `${credited.production}:of`,
      ]),
    );
  });

  it('lets clients and CDNs keep the answer, and revalidate it', async () => {
    const { first, second } = await revalidate(
      `/v1/people/${personId}/neighborhood`,
    );
    expect(first.headers['cache-control']).toBe('public, max-age=300');
    expect(first.headers.etag).toMatch(/^"[\w\-]+"$/v);
    expect(second.statusCode).toBe(HttpStatus.NOT_MODIFIED);
  });

  it('answers 404 for an id the graph has no person with', async () => {
    const id = randomUUID();
    const response = await app.inject({
      method: 'GET',
      url: `/v1/people/${id}/neighborhood`,
    });
    expect(response.statusCode).toBe(HttpStatus.NOT_FOUND);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(problemSchema.parse(response.json())).toMatchObject({
      code: 'not_found',
      detail: `The graph has no person with the id ${id}.`,
    });
  });

  it('answers 400 for an id that is not a UUID', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/v1/people/sora-fujinami/neighborhood',
    });
    expect(response.statusCode).toBe(HttpStatus.BAD_REQUEST);
    expect(problemSchema.parse(response.json())).toMatchObject({
      code: 'invalid_request',
    });
  });
});
