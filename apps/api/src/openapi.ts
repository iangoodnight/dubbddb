import { HttpStatus, problemSchema } from '@dubbddb/contracts';
import swagger from '@fastify/swagger';
import type { FastifyReply } from 'fastify';
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
} from 'fastify-type-provider-zod';
import { z } from 'zod';

import { requiresSession } from './access.ts';
import type { App } from './app.ts';
import { mergePatchMediaType } from './conventions.ts';
import { problemMediaType } from './problems.ts';

/** The media type of every body except problem details. */
export const jsonMediaType = 'application/json';

/**
 * The groups that the document lists operations under. Every operation names
 * one.
 */
const tags = [
  {
    description:
      'Accounts: the signed-in account, its sessions, invitations, and roles. Signing in itself is under /auth, outside this document.',
    name: 'accounts',
  },
  { description: 'Whether the API and its databases are up.', name: 'health' },
  { description: 'People who voice characters.', name: 'people' },
];

/** What the document calls the session cookie, its one security scheme. */
const sessionScheme = 'session';

/**
 * An OpenAPI document, as far as `withoutUnusedSchemas` and `withOpenResponses`
 * read it.
 */
interface DocumentWithSchemas {
  readonly components?: {
    readonly schemas?: Readonly<Record<string, unknown>>;
  };
  readonly paths?: unknown;
}

const schemaReferencePrefix = '#/components/schemas/';

/**
 * A response with no body, such as a `204`: a schema of `null`, which the
 * OpenAPI document shows as a response without content.
 */
export function emptyResponse(description: string): z.ZodNull {
  return z.null().meta({ description });
}

/**
 * A response whose body matches `schema`, as an OpenAPI response object, so the
 * document says what the response means.
 */
export function jsonResponse<Schema extends z.ZodType>(
  description: string,
  schema: Schema,
): {
  content: { [jsonMediaType]: { schema: Schema } };
  description: string;
} {
  return { content: { [jsonMediaType]: { schema } }, description };
}

/**
 * Answers `status`, `204 No Content` unless another is given, with no content,
 * which `emptyResponse`'s schema types as `null`.
 */
export function sendNoContent(
  reply: FastifyReply,
  status: HttpStatus = HttpStatus.NO_CONTENT,
): FastifyReply {
  return status === HttpStatus.NO_CONTENT
    ? // eslint-disable-next-line unicorn/no-null -- A 204 has no body, which its schema describes as null.
      reply.code(status).send(null)
    : reply.code(status).send();
}

const problemContent = { [problemMediaType]: { schema: problemSchema } };

/**
 * An error particular to a route, such as a 404 for an id it doesn't know,
 * which the route describes as problem details.
 */
export function problemResponse(description: string): {
  content: typeof problemContent;
  description: string;
} {
  return { content: problemContent, description };
}

/**
 * Problem details, for every error that a route doesn't list on its own. Each
 * route spreads them into its responses, after any error particular to it.
 */
export const problemResponses = {
  '4xx': problemResponse(
    "The request can't be answered as sent. Problem details say why.",
  ),
  '5xx': problemResponse(
    'The API failed, or is shedding load. Problem details say which.',
  ),
};

/**
 * Registers `@fastify/swagger`, which describes every route added after it in
 * an OpenAPI 3.1 document built from the routes' Zod schemas. Each operation
 * says whether it needs the session cookie, from the access that its route
 * declares; an app without accounts has no `cookieName`, and no route that
 * needs one. The document keeps only the component schemas that operations use,
 * and leaves the schemas of responses open to new members. `app.swagger()`
 * returns the document, and `pnpm api:openapi` writes it to `openapi.json`.
 */
export async function describeRoutes(
  app: App,
  {
    cookieName,
    version,
  }: {
    readonly cookieName?: string | undefined;
    readonly version: string;
  },
): Promise<void> {
  await app.register(swagger, {
    openapi: {
      ...(cookieName !== undefined && {
        components: {
          securitySchemes: {
            [sessionScheme]: {
              description:
                'The session of a signed-in account, as an `HttpOnly` cookie. Signing in, under /auth, sets it.',
              in: 'cookie',
              name: cookieName,
              type: 'apiKey',
            },
          },
        },
      }),
      info: {
        contact: {
          name: 'dubbddb',
          url: 'https://github.com/iangoodnight/dubbddb/issues',
        },
        description:
          'The API behind dubbddb, a fan-curated database of anime dub voice actors, explored as a graph.',
        license: { identifier: 'MIT', name: 'MIT' },
        title: 'dubbddb API',
        version,
      },
      openapi: '3.1.1',
      // Production runs the latest release, and staging the tip of `main`
      // (ADR 0007), with fictional data.
      servers: [
        {
          description: 'Production, which runs the latest release.',
          url: 'https://api.dubbddb.com',
        },
        {
          description:
            'Staging, which runs the latest `main` on fictional data.',
          url: 'https://api.staging.dubbddb.com',
        },
      ],
      tags,
    },
    transform: ({ schema, ...rest }) =>
      jsonSchemaTransform({
        ...rest,
        schema: {
          ...schema,
          // PATCH takes JSON Merge Patch alone, and swagger lists
          // application/json for a route that doesn't name its body's type.
          ...(rest.route.method === 'PATCH' && {
            consumes: [mergePatchMediaType],
          }),
          security: requiresSession(rest.route.config?.access)
            ? [{ [sessionScheme]: [] }]
            : [],
        },
      }),
    transformObject: (document) =>
      withOpenResponses(
        withoutUnusedSchemas(jsonSchemaTransformObject(document)),
      ),
  });
}

/** Whether `value` is an object other than an array. */
function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * `value` with `update` applied to each of its members, or `value` as it is
 * when it isn't an object.
 */
function mapMembers(
  value: unknown,
  update: (member: unknown) => unknown,
): unknown {
  return isObject(value)
    ? Object.fromEntries(
        Object.entries(value).map(([key, member]) => [key, update(member)]),
      )
    : value;
}

/** The values of `value`'s members, or none when it isn't an object. */
function membersOf(value: unknown): unknown[] {
  return isObject(value) ? Object.values(value) : [];
}

/**
 * `value` with every object schema in it, at any depth, open to members it
 * doesn't list: without `additionalProperties: false`.
 */
function openObjectSchemas(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => openObjectSchemas(item));
  }
  if (!isObject(value)) {
    return value;
  }
  const isClosed =
    value['type'] === 'object' && value['additionalProperties'] === false;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !isClosed || key !== 'additionalProperties')
      .map(([key, member]) => [key, openObjectSchemas(member)]),
  );
}

/**
 * `operation` with the schemas of its responses open to new members, or
 * `operation` as it is when it isn't an operation.
 */
function operationWithOpenResponses(operation: unknown): unknown {
  return isObject(operation) && operation['responses'] !== undefined
    ? { ...operation, responses: openObjectSchemas(operation['responses']) }
    : operation;
}

/** The responses of every operation in `paths`. */
function responsesIn(paths: unknown): unknown[] {
  return membersOf(paths)
    .flatMap((pathItem) => membersOf(pathItem))
    .filter((operation) => isObject(operation))
    .map((operation) => operation['responses']);
}

/** The names of the component schemas that `value` refers to, at any depth. */
function* schemaReferences(value: unknown): Generator<string> {
  if (typeof value !== 'object' || value === null) {
    return;
  }
  for (const [key, child] of Object.entries(value)) {
    if (
      key === '$ref' &&
      typeof child === 'string' &&
      child.startsWith(schemaReferencePrefix)
    ) {
      yield child.slice(schemaReferencePrefix.length);
    } else {
      yield* schemaReferences(child);
    }
  }
}

/**
 * The names of the component schemas that `value` uses, directly or through
 * other component schemas.
 */
function usedSchemas(
  value: unknown,
  schemas: Readonly<Record<string, unknown>>,
): ReadonlySet<string> {
  const used = new Set<string>();
  const visit = (part: unknown): void => {
    for (const name of schemaReferences(part)) {
      if (used.has(name)) {
        continue;
      }
      used.add(name);
      visit(schemas[name]);
    }
  };
  visit(value);
  return used;
}

/**
 * `document` with the schemas of its responses open to new members. The type
 * provider writes them in Zod's output mode, which closes every object with
 * `additionalProperties: false`, since parsing drops the members a schema
 * doesn't list. A client that took that at its word would reject a response
 * with a member added later, which the compatibility rules in
 * docs/conventions/http-api.md allow. The schemas of requests stay as they are.
 */
function withOpenResponses<Document extends DocumentWithSchemas>(
  document: Document,
): Document {
  const paths = mapMembers(document.paths, (pathItem) =>
    mapMembers(pathItem, operationWithOpenResponses),
  );
  const schemas = document.components?.schemas;
  if (schemas === undefined) {
    return { ...document, paths };
  }
  const used = usedSchemas(responsesIn(document.paths), schemas);
  return {
    ...document,
    components: {
      ...document.components,
      schemas: Object.fromEntries(
        Object.entries(schemas).map(([name, schema]) => [
          name,
          used.has(name) ? openObjectSchemas(schema) : schema,
        ]),
      ),
    },
    paths,
  };
}

/**
 * `document` with only the component schemas that its operations use, directly
 * or through other schemas. The type provider adds two for each named schema,
 * one for requests with an `Input` suffix and one for responses, and most
 * schemas only ever appear in one of the two.
 */
function withoutUnusedSchemas<Document extends DocumentWithSchemas>(
  document: Document,
): Document {
  const schemas = document.components?.schemas;
  if (schemas === undefined) {
    return document;
  }
  const used = usedSchemas(document.paths, schemas);
  return {
    ...document,
    components: {
      ...document.components,
      schemas: Object.fromEntries(
        Object.entries(schemas).filter(([name]) => used.has(name)),
      ),
    },
  };
}
