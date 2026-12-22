import type { Person } from '@dubbddb/contracts';
import {
  HttpStatus,
  neighborhoodSchema,
  personSchema,
} from '@dubbddb/contracts';
import type { Database, Kysely } from '@dubbddb/db';
import type { Driver } from '@dubbddb/graph';
import { readNeighborhood } from '@dubbddb/graph';
import { z } from 'zod';

import type { App } from './app.ts';
import { jsonResponse, problemResponse, problemResponses } from './openapi.ts';
import { sendProblem } from './problems.ts';

/**
 * How long a client or a CDN may reuse a read of the catalog or the graph
 * before it revalidates with the ETag, in seconds.
 */
const catalogMaxAge = 300;

/**
 * The Cache-Control of a successful read of the catalog or the graph. Reads
 * never depend on the session, so a CDN may store them.
 */
const catalogCacheControl = `public, max-age=${String(catalogMaxAge)}`;

/** What the people routes read from. */
export interface PeopleOptions {
  readonly database: Kysely<Database>;
  readonly graph: Driver;
}

const personParameters = z.object({ id: personSchema.shape.id });

/**
 * Adds `GET /v1/people/{id}`, which reads a person from the catalog, with their
 * aliases, and `GET /v1/people/{id}/neighborhood`, which reads the part of the
 * graph around them.
 */
export function peopleRoutes(
  app: App,
  { database, graph }: PeopleOptions,
): void {
  app.get(
    '/v1/people/:id',
    {
      config: { access: 'public', cacheControl: catalogCacheControl },
      schema: {
        description:
          'Reads a person from the catalog, with their other names: in their native script, romanized, and stage names.',
        operationId: 'getPerson',
        params: personParameters,
        response: {
          [HttpStatus.NOT_FOUND]: problemResponse(
            'The catalog has no person with the id.',
          ),
          [HttpStatus.OK]: jsonResponse('The person.', personSchema),
          ...problemResponses,
        },
        summary: 'Get a person',
        tags: ['people'],
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const person = await readPerson(database, id);
      return (
        person ??
        (await sendProblem(
          request,
          reply,
          'not_found',
          `The catalog has no person with the id ${id}.`,
        ))
      );
    },
  );
  app.get(
    '/v1/people/:id/neighborhood',
    {
      config: { access: 'public', cacheControl: catalogCacheControl },
      schema: {
        description:
          'Reads the part of the graph around a person: the characters they voiced, every credit for those characters, and the people, productions, and works that the credits name. The body is a graphology serialized graph, which `Graph.from()` reads. A person reaches the graph a few seconds after they reach the catalog.',
        operationId: 'getPersonNeighborhood',
        params: personParameters,
        response: {
          [HttpStatus.NOT_FOUND]: problemResponse(
            "The graph has no person with the id, or doesn't have them yet.",
          ),
          [HttpStatus.OK]: jsonResponse(
            'The neighborhood.',
            neighborhoodSchema,
          ),
          ...problemResponses,
        },
        summary: "Get a person's neighborhood",
        tags: ['people'],
      },
    },
    async (request, reply) => {
      const { id } = request.params;
      const neighborhood = await readNeighborhood(graph, id);
      return (
        neighborhood ??
        (await sendProblem(
          request,
          reply,
          'not_found',
          `The graph has no person with the id ${id}.`,
        ))
      );
    },
  );
}

/**
 * Reads the person with `id`, or nothing when there's no such person. Their
 * aliases come in the catalog's order of kinds, then by name and language, so
 * the same data always makes the same body, and the same ETag.
 */
async function readPerson(
  database: Kysely<Database>,
  id: string,
): Promise<Person | undefined> {
  const person = await database
    .selectFrom('person')
    .select(['id', 'name', 'nameLanguage'])
    .where('id', '=', id)
    .executeTakeFirst();
  if (person === undefined) {
    return undefined;
  }
  const aliases = await database
    .selectFrom('personAlias')
    .select(['kind', 'language', 'name'])
    .where('personId', '=', id)
    .orderBy('kind')
    .orderBy('name')
    .orderBy('language')
    .execute();
  return { ...person, aliases };
}
