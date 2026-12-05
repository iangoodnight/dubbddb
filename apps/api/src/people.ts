import type { Database } from '@dubbddb/db';
import type { Kysely } from 'kysely';

import { HttpStatus, type Person, personSchema } from '@dubbddb/contracts';
import { z } from 'zod';

import type { App } from './app.ts';

import { jsonResponse, problemResponse, problemResponses } from './openapi.ts';
import { sendProblem } from './problems.ts';

/**
How long a client or a CDN may reuse a read of the catalog before it
revalidates with the ETag, in seconds.
*/
const catalogMaxAge = 300;

/**
The Cache-Control of a successful read of the catalog. Reads never depend on
the session, so a CDN may store them.
*/
const catalogCacheControl = `public, max-age=${String(catalogMaxAge)}`;

/**
What the people routes read from.
*/
export interface PeopleOptions {
  readonly database: Kysely<Database>;
}

const personParameters = z.object({ id: personSchema.shape.id });

/**
Adds `GET /v1/people/{id}`, which reads a person from the catalog, with their
aliases.
*/
export function peopleRoutes(app: App, { database }: PeopleOptions): void {
  app.get(
    '/v1/people/:id',
    {
      config: { cacheControl: catalogCacheControl },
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
        sendProblem(
          request,
          reply,
          'not_found',
          `The catalog has no person with the id ${id}.`,
        )
      );
    },
  );
}

/**
Reads the person with `id`, or nothing when there's no such person. Their
aliases come in the catalog's order of kinds, then by name and language, so
the same data always makes the same body, and the same ETag.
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
