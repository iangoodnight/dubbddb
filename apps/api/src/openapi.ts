import type { z } from 'zod';

import { problemSchema } from '@dubbddb/contracts';
import swagger from '@fastify/swagger';
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
} from 'fastify-type-provider-zod';

import type { App } from './app.ts';

import { defaultPort } from './environment.ts';
import { problemMediaType } from './problems.ts';

/**
The media type of every body except problem details.
*/
export const jsonMediaType = 'application/json';

/**
The groups that the document lists operations under. Every operation names
one.
*/
const tags = [
  { description: 'Whether the API and its databases are up.', name: 'health' },
  { description: 'People who voice characters.', name: 'people' },
];

/**
An OpenAPI document, as far as `withoutUnusedSchemas` reads it.
*/
interface DocumentWithSchemas {
  readonly components?: {
    readonly schemas?: Readonly<Record<string, unknown>>;
  };
  readonly paths?: unknown;
}

const schemaReferencePrefix = '#/components/schemas/';

/**
A response whose body matches `schema`, as an OpenAPI response object, so the
document says what the response means.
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

const problemContent = { [problemMediaType]: { schema: problemSchema } };

/**
An error particular to a route, such as a 404 for an id it doesn't know, which
the route describes as problem details.
*/
export function problemResponse(description: string): {
  content: typeof problemContent;
  description: string;
} {
  return { content: problemContent, description };
}

/**
Problem details, for every error that a route doesn't list on its own. Each
route spreads them into its responses, after any error particular to it.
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
Registers @fastify/swagger, which describes every route added after it in an
OpenAPI 3.1 document built from the routes' Zod schemas. `app.swagger()`
returns the document, and `pnpm api:openapi` writes it to `openapi.json`.
*/
export async function describeRoutes(app: App, version: string): Promise<void> {
  await app.register(swagger, {
    openapi: {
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
      // No operation needs credentials yet. One that does will name the scheme
      // it needs.
      security: [],
      servers: [
        {
          description: 'The API on this machine, as `pnpm api:dev` runs it.',
          url: `http://localhost:${String(defaultPort)}`,
        },
      ],
      tags,
    },
    transform: jsonSchemaTransform,
    transformObject: (document) =>
      withoutUnusedSchemas(jsonSchemaTransformObject(document)),
  });
}

/**
The names of the component schemas that `value` refers to, at any depth.
*/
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
`document` with only the component schemas that its operations use, directly
or through other schemas. The type provider adds two for each named schema,
one for requests with an `Input` suffix and one for responses, and most
schemas only ever appear in one of the two.
*/
function withoutUnusedSchemas<Document extends DocumentWithSchemas>(
  document: Document,
): Document {
  const schemas = document.components?.schemas;
  if (schemas === undefined) {
    return document;
  }
  const used = new Set<string>();
  const visit = (value: unknown): void => {
    for (const name of schemaReferences(value)) {
      if (used.has(name)) {
        continue;
      }
      used.add(name);
      visit(schemas[name]);
    }
  };
  visit(document.paths);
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
