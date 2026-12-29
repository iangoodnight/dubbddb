import { HttpStatus, problemSchema } from '@dubbddb/contracts';
import swagger from '@fastify/swagger';
import type { FastifyReply } from 'fastify';
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
} from 'fastify-type-provider-zod';
import { z } from 'zod';

import { cookieChallenge, isWrite, requiresSession } from './access.ts';
import type { App } from './app.ts';
import { mergePatchMediaType } from './conventions.ts';
import { csrfTokenHeader } from './csrf.ts';
import { problemMediaType, retryAfterSeconds } from './problems.ts';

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

/** What the document calls the session cookie, as a security scheme. */
const sessionScheme = 'session';

/** What it calls the CSRF token that a write sends beside the cookie. */
const csrfScheme = 'csrfToken';

/** An `ETag`, for the examples of the headers that carry one. */
const exampleTag = '"47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU"';

/**
 * The headers that set a write's conditions, which the document defines once
 * each (RFC 9110, section 13.1).
 */
const conditions = [
  {
    description:
      'Makes the write go ahead only if the resource still has one of these tags, each an `ETag` that a `GET` of this path sent, or, for `*`, only if the resource exists. Otherwise the answer is `412`, and nothing changes. No tag matches on a path without a `GET`.',
    example: exampleTag,
    in: 'header',
    name: 'If-Match',
    required: false,
    schema: { type: 'string' },
  },
  {
    description:
      'Makes the write go ahead only if the resource has none of these tags, or, for `*`, only if it doesn’t exist yet. Otherwise the answer is `412`, and nothing changes.',
    example: '*',
    in: 'header',
    name: 'If-None-Match',
    required: false,
    schema: { type: 'string' },
  },
] as const;

/** A header that a client acts on, and the responses that carry it. */
interface ClientHeader {
  readonly description: string;
  readonly example: number | string;
  /** The one method whose responses carry it, unless every method's do. */
  readonly method?: 'get' | 'patch' | 'post';
  readonly name: string;
  readonly schema: {
    readonly format?: string;
    readonly minimum?: number;
    readonly type: 'integer' | 'string';
  };
  readonly statuses: readonly HttpStatus[];
}

/** An OpenAPI document, as far as the functions that finish it read it. */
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
    "The API failed unexpectedly. The problem's instance names the request in the API's logs.",
  ),
};

/**
 * Registers `@fastify/swagger`, which describes every route added after it in
 * an OpenAPI 3.1 document built from the routes' Zod schemas. What the API
 * decides for a route outside its schema comes from the route's own options:
 * the type of a PATCH's body, whether the route needs the session cookie and a
 * CSRF token, the errors that shared code answers, the headers that a client
 * acts on, and those that set a write's conditions. An app without accounts has
 * no `cookieName`, and no route that needs one. The document keeps only the
 * component schemas that operations use, and leaves the schemas of responses
 * open to new members. `app.swagger()` returns the document, and
 * `pnpm api:openapi` writes it to `openapi.json`.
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
  const headers = clientHeaders(cookieName);
  await app.register(swagger, {
    openapi: {
      components: {
        headers: Object.fromEntries(
          headers.map(({ description, example, name, schema }) => [
            name,
            { description, example, schema },
          ]),
        ),
        parameters: Object.fromEntries(
          conditions.map((condition) => [condition.name, condition]),
        ),
        ...(cookieName !== undefined && {
          securitySchemes: {
            [csrfScheme]: {
              description:
                'The CSRF token of the session, which a write sends along with the session’s cookie. `GET /auth/get-session`, outside this document, sends it in a response header of the same name.',
              in: 'header',
              name: csrfTokenHeader,
              type: 'apiKey',
            },
            [sessionScheme]: {
              description:
                'The session of a signed-in account, as an `HttpOnly` cookie. Signing in, under /auth, sets it.',
              in: 'cookie',
              name: cookieName,
              type: 'apiKey',
            },
          },
        }),
      },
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
    transform: ({ schema, ...rest }) => {
      const { config, method } = rest.route;
      const isPatch = method === 'PATCH';
      const isSignedIn = requiresSession(config?.access);
      const canWrite = [method].flat().some((each) => isWrite(each));
      return jsonSchemaTransform({
        ...rest,
        schema: {
          ...schema,
          // PATCH takes JSON Merge Patch alone, and swagger lists
          // application/json for a route that doesn't name its body's type.
          ...(isPatch && { consumes: [mergePatchMediaType] }),
          response: {
            ...sharedErrors({
              canWrite,
              isLimited: config?.rateLimit !== false,
              isPatch,
              isSignedIn,
              takesBody: rest.route.schema?.body !== undefined,
            }),
            ...responsesOf(schema),
          },
          security:
            cookieName === undefined
              ? []
              : credentialsOf({ canWrite, isSignedIn }),
        },
      });
    },
    transformObject: (document) => {
      const used = withoutUnusedSchemas(jsonSchemaTransformObject(document));
      return withOpenResponses(
        withConditions(withClientHeaders(used, headers)),
      );
    },
  });
}

/**
 * The headers that a client acts on, which the document defines once each. Only
 * an app with accounts, which has a `cookieName`, asks for a session.
 */
function clientHeaders(
  cookieName: string | undefined,
): readonly ClientHeader[] {
  return [
    {
      description: 'The one media type that a `PATCH` body may have.',
      example: mergePatchMediaType,
      method: 'patch',
      name: 'Accept-Patch',
      schema: { type: 'string' },
      statuses: [HttpStatus.UNSUPPORTED_MEDIA_TYPE],
    },
    {
      description:
        'A strong tag for this body. For as long as the body would be the same, a `GET` that sends the tag in `If-None-Match` gets `304`, without a body, and a write to this path that sends it in `If-Match` goes ahead.',
      example: exampleTag,
      method: 'get',
      name: 'ETag',
      schema: { type: 'string' },
      statuses: [HttpStatus.OK],
    },
    {
      description: 'The path of the resource that the request made.',
      example: '/v1/invitations/0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d',
      method: 'post',
      name: 'Location',
      schema: { format: 'uri-reference', type: 'string' },
      statuses: [HttpStatus.CREATED],
    },
    {
      description: 'How many seconds to wait before trying again.',
      example: retryAfterSeconds,
      name: 'Retry-After',
      schema: { minimum: 0, type: 'integer' },
      statuses: [HttpStatus.TOO_MANY_REQUESTS, HttpStatus.SERVICE_UNAVAILABLE],
    },
    ...(cookieName === undefined
      ? []
      : [
          {
            description:
              'A challenge that names the session cookie, which signing in sets.',
            example: cookieChallenge({ cookieName }),
            name: 'WWW-Authenticate',
            schema: { type: 'string' },
            statuses: [HttpStatus.UNAUTHORIZED],
          } as const,
        ]),
  ];
}

/**
 * What a request to a route has to bring, any one entry of the list being
 * enough: the session cookie where the route needs an account, and with it, for
 * a write, the CSRF token (ADR 0028). A public write takes a request with
 * neither, or with both.
 */
function credentialsOf({
  canWrite,
  isSignedIn,
}: {
  readonly canWrite: boolean;
  readonly isSignedIn: boolean;
}): Record<string, string[]>[] {
  const session = {
    ...(canWrite && { [csrfScheme]: [] }),
    [sessionScheme]: [],
  };
  if (isSignedIn) {
    return [session];
  }
  return canWrite ? [{}, session] : [];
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
  update: (member: unknown, key: string) => unknown,
): unknown {
  return isObject(value)
    ? Object.fromEntries(
        Object.entries(value).map(([key, member]) => [
          key,
          update(member, key),
        ]),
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
 * `operation` with references to the headers that set a write's conditions, after
 * its own parameters, or `operation` as it is when it isn't an operation.
 */
function operationWithConditions(operation: unknown): unknown {
  if (!isObject(operation)) {
    return operation;
  }
  const parameters: readonly unknown[] = Array.isArray(operation['parameters'])
    ? operation['parameters']
    : [];
  return {
    ...operation,
    parameters: [
      ...parameters,
      ...conditions.map(({ name }) => ({
        $ref: `#/components/parameters/${name}`,
      })),
    ],
  };
}

/**
 * `operation` with a reference, in each of its responses, to those of `headers`
 * that the response's status carries, or `operation` as it is when it isn't an
 * operation.
 */
function operationWithHeaders(
  operation: unknown,
  headers: readonly ClientHeader[],
): unknown {
  return isObject(operation)
    ? {
        ...operation,
        responses: mapMembers(operation['responses'], (response, status) =>
          responseWithHeaders(
            response,
            headers.filter(({ statuses }) =>
              statuses.some((each) => String(each) === status),
            ),
          ),
        ),
      }
    : operation;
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

/** The responses that a route's schema lists, by status, if it has any. */
function responsesOf(
  schema: undefined | { readonly response?: unknown },
): Readonly<Record<string, unknown>> {
  return isObject(schema?.response) ? schema.response : {};
}

/** `response` with a reference to each of `headers`, if there are any. */
function responseWithHeaders(
  response: unknown,
  headers: readonly ClientHeader[],
): unknown {
  return isObject(response) && headers.length > 0
    ? {
        ...response,
        headers: Object.fromEntries(
          headers.map(({ name }) => [
            name,
            { $ref: `#/components/headers/${name}` },
          ]),
        ),
      }
    : response;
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
 * The errors that shared code answers for a route, by status, each on its own
 * since a header of its own says what a client can do about it. A route that
 * lists one of them itself, as `GET /health` does its `503`, describes it
 * instead.
 */
function sharedErrors({
  canWrite,
  isLimited,
  isPatch,
  isSignedIn,
  takesBody,
}: {
  readonly canWrite: boolean;
  readonly isLimited: boolean;
  readonly isPatch: boolean;
  readonly isSignedIn: boolean;
  readonly takesBody: boolean;
}): Readonly<Record<string, ReturnType<typeof problemResponse>>> {
  return {
    [HttpStatus.SERVICE_UNAVAILABLE]: problemResponse(
      'The API is shedding load. `Retry-After` says when to retry.',
    ),
    ...(isLimited && {
      [HttpStatus.TOO_MANY_REQUESTS]: problemResponse(
        'The client has used its rate limit. `Retry-After` says when to retry.',
      ),
    }),
    ...(isPatch && {
      [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: problemResponse(
        "The body isn't a merge patch. `Accept-Patch` names the type it takes.",
      ),
    }),
    ...(isSignedIn && {
      [HttpStatus.UNAUTHORIZED]: problemResponse(
        'The route needs an account, and the request brings no session.',
      ),
    }),
    ...(canWrite && {
      [HttpStatus.PRECONDITION_FAILED]: problemResponse(
        '`If-Match` or `If-None-Match` is false for the resource as it is now, so nothing changed.',
      ),
    }),
    ...(takesBody && {
      [HttpStatus.CONTENT_TOO_LARGE]: problemResponse(
        'The body is over the size limit, which `detail` names.',
      ),
      [HttpStatus.UNPROCESSABLE_CONTENT]: problemResponse(
        'The body fails its schema.',
      ),
    }),
  };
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

/** `document` with each response's own of `headers`, as references to them. */
function withClientHeaders<Document extends DocumentWithSchemas>(
  document: Document,
  headers: readonly ClientHeader[],
): Document {
  return {
    ...document,
    paths: mapMembers(document.paths, (pathItem) =>
      mapMembers(pathItem, (operation, method) =>
        operationWithHeaders(
          operation,
          headers.filter((each) => (each.method ?? method) === method),
        ),
      ),
    ),
  };
}

/** `document` with the headers that set a write's conditions on each write. */
function withConditions<Document extends DocumentWithSchemas>(
  document: Document,
): Document {
  return {
    ...document,
    paths: mapMembers(document.paths, (pathItem) =>
      mapMembers(pathItem, (operation, method) =>
        isWrite(method) ? operationWithConditions(operation) : operation,
      ),
    ),
  };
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
