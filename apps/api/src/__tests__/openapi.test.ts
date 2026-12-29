import { HttpStatus } from '@dubbddb/contracts';
import Fastify from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  generateOpenApiDocument,
  openApiDocumentPath,
} from '../../scripts/openapi-document.ts';
import { describeRoutes, jsonMediaType, jsonResponse } from '../openapi.ts';
import { operationKeys } from '../testing/support.ts';

const operationSchema = z.object({
  requestBody: z.unknown().optional(),
  responses: z.unknown(),
});

const pathItemSchema = z.record(z.string(), operationSchema);

const namedSchemas = z.record(z.string(), z.unknown());

/** The document's parts that say what requests send, and what they get back. */
const documentSchema = z.object({
  components: z.object({ schemas: namedSchemas }),
  paths: z.record(z.string(), pathItemSchema),
});

/**
 * What each object schema in `value`, at any depth, says of the members it
 * doesn't define: `false` when it takes none.
 */
function additionalPropertiesIn(value: unknown): readonly unknown[] {
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  const own =
    'type' in value && value.type === 'object'
      ? [
          'additionalProperties' in value
            ? value.additionalProperties
            : undefined,
        ]
      : [];
  return [
    ...own,
    ...Object.values(value).flatMap((member) => additionalPropertiesIn(member)),
  ];
}

describe('openapi.json', () => {
  // Redocly lints the committed document (redocly.yaml). This test makes sure
  // that the document it lints is the one the routes describe.
  it('matches the document generated from the routes', async () => {
    const committed = await readFile(openApiDocumentPath, 'utf8');
    expect(
      committed,
      'The OpenAPI document is out of date. Run `pnpm api:openapi`.',
    ).toBe(await generateOpenApiDocument());
  });

  it('closes every object that a request sends, and none that a response does', async () => {
    const { components, paths } = documentSchema.parse(
      JSON.parse(await readFile(openApiDocumentPath, 'utf8')),
    );
    const operations = Object.values(paths).flatMap((path) =>
      Object.values(path),
    );
    // The type provider names the schemas that requests use with this suffix.
    const named = Object.groupBy(
      Object.entries(components.schemas),
      ([name]) => (name.endsWith('Input') ? 'requests' : 'responses'),
    );
    const sent = additionalPropertiesIn([
      named.requests,
      operations.map(({ requestBody }) => requestBody),
    ]);
    const answered = additionalPropertiesIn([
      named.responses,
      operations.map(({ responses }) => responses),
    ]);
    expect(new Set(sent)).toStrictEqual(new Set([false]));
    expect(answered).not.toContain(false);
  });
});

/**
 * A note, with a name, so that the document refers to it as a component. It's
 * strict, so Zod writes it closed for requests as well as responses.
 */
const noteSchema = z
  .strictObject({ author: z.object({ name: z.string() }), text: z.string() })
  .meta({ id: 'Note' });

/** What the note routes answer with, though nothing here requests them. */
const emptyNote = { author: { name: '' }, text: '' };

const noteCountSchema = z.object({
  count: z.int(),
  latest: z.object({ text: z.string() }),
});

/**
 * The document that `describeRoutes` makes for three routes: one that takes a
 * note and answers with it, one that patches a note and needs a session, and
 * one that nothing limits, whose response schema has no name, and which has a
 * `503` of its own.
 */
async function describeNoteRoutes(): Promise<unknown> {
  const app = Fastify().withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  await describeRoutes(app, { cookieName: 'session', version: '0.0.0' });
  app.post(
    '/notes',
    {
      schema: {
        body: noteSchema,
        response: {
          [HttpStatus.CREATED]: jsonResponse('The note.', noteSchema),
        },
      },
    },
    () => emptyNote,
  );
  app.patch(
    '/notes/:id',
    {
      config: { access: 'signed-in' },
      schema: {
        body: noteSchema,
        response: { [HttpStatus.OK]: jsonResponse('The note.', noteSchema) },
      },
    },
    () => emptyNote,
  );
  app.get(
    '/notes/count',
    {
      config: { rateLimit: false },
      schema: {
        response: {
          [HttpStatus.OK]: jsonResponse('How many notes.', noteCountSchema),
          [HttpStatus.SERVICE_UNAVAILABLE]: jsonResponse(
            'How many notes, as of an hour ago.',
            noteCountSchema,
          ),
        },
      },
    },
    () => ({ count: 0, latest: { text: '' } }),
  );
  await app.ready();
  try {
    return app.swagger();
  } finally {
    await app.close();
  }
}

describe('describeRoutes', () => {
  it('leaves the objects that responses send open to new members', async () => {
    const document = await describeNoteRoutes();
    const note = ['components', 'schemas', 'Note'];
    expect(document).toHaveProperty([...note, 'required'], ['author', 'text']);
    expect(document).not.toHaveProperty([...note, 'additionalProperties']);
    expect(document).not.toHaveProperty([
      ...note,
      'properties',
      'author',
      'additionalProperties',
    ]);
    const count = [
      'paths',
      '/notes/count',
      'get',
      'responses',
      String(HttpStatus.OK),
      'content',
      jsonMediaType,
      'schema',
    ];
    expect(document).toHaveProperty(
      [...count, 'required'],
      ['count', 'latest'],
    );
    expect(document).not.toHaveProperty([...count, 'additionalProperties']);
    expect(document).not.toHaveProperty([
      ...count,
      'properties',
      'latest',
      'additionalProperties',
    ]);
  });

  it('keeps request objects as strict as their schemas', async () => {
    const document = await describeNoteRoutes();
    expect(document).toHaveProperty(
      ['components', 'schemas', 'NoteInput', 'additionalProperties'],
      false,
    );
    expect(document).toHaveProperty(
      [
        'paths',
        '/notes',
        'post',
        'requestBody',
        'content',
        jsonMediaType,
        'schema',
        '$ref',
      ],
      '#/components/schemas/NoteInput',
    );
  });

  it.each([
    {
      header: 'Accept-Patch',
      route: { method: 'PATCH', url: '/notes/:id' },
      status: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
    },
    {
      header: 'ETag',
      route: { method: 'GET', url: '/notes/count' },
      status: HttpStatus.OK,
    },
    {
      header: 'Location',
      route: { method: 'POST', url: '/notes' },
      status: HttpStatus.CREATED,
    },
    {
      header: 'Retry-After',
      route: { method: 'POST', url: '/notes' },
      status: HttpStatus.TOO_MANY_REQUESTS,
    },
    {
      header: 'Retry-After',
      route: { method: 'POST', url: '/notes' },
      status: HttpStatus.SERVICE_UNAVAILABLE,
    },
    {
      header: 'WWW-Authenticate',
      route: { method: 'PATCH', url: '/notes/:id' },
      status: HttpStatus.UNAUTHORIZED,
    },
  ])(
    'names $header on the $status of $route.method $route.url',
    async ({ header, route, status }) => {
      const document = await describeNoteRoutes();
      expect(document).toHaveProperty(['components', 'headers', header]);
      expect(document).toHaveProperty(
        [...operationKeys(route), 'responses', String(status), 'headers'],
        { [header]: { $ref: `#/components/headers/${header}` } },
      );
    },
  );

  it.each([
    { method: 'PATCH', url: '/notes/:id' },
    { method: 'POST', url: '/notes' },
  ])(
    'names the conditions of $method $url, and the 412 for a false one',
    async (route) => {
      const document = await describeNoteRoutes();
      expect(document).toHaveProperty(
        [...operationKeys(route), 'parameters'],
        expect.arrayContaining([
          { $ref: '#/components/parameters/If-Match' },
          { $ref: '#/components/parameters/If-None-Match' },
        ]),
      );
      expect(document).toHaveProperty([
        ...operationKeys(route),
        'responses',
        String(HttpStatus.PRECONDITION_FAILED),
      ]);
    },
  );

  it.each(['If-Match', 'If-None-Match'])(
    'defines %s once, as a header that a request may leave out',
    async (name) => {
      await expect(describeNoteRoutes()).resolves.toHaveProperty(
        ['components', 'parameters', name],
        expect.objectContaining({ in: 'header', name, required: false }),
      );
    },
  );

  it('gives a read no conditions', async () => {
    await expect(describeNoteRoutes()).resolves.not.toHaveProperty([
      ...operationKeys({ method: 'GET', url: '/notes/count' }),
      'parameters',
    ]);
  });

  it('lists only the shared errors that a route can answer', async () => {
    const document = await describeNoteRoutes();
    const responses = [
      ...operationKeys({ method: 'GET', url: '/notes/count' }),
      'responses',
    ];
    for (const status of [
      HttpStatus.UNAUTHORIZED,
      HttpStatus.PRECONDITION_FAILED,
      HttpStatus.CONTENT_TOO_LARGE,
      HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      HttpStatus.UNPROCESSABLE_CONTENT,
      HttpStatus.TOO_MANY_REQUESTS,
    ]) {
      expect(document).not.toHaveProperty([...responses, String(status)]);
    }
  });

  it.each([
    {
      route: { method: 'PATCH', url: '/notes/:id' },
      status: HttpStatus.CONTENT_TOO_LARGE,
    },
    {
      route: { method: 'PATCH', url: '/notes/:id' },
      status: HttpStatus.UNPROCESSABLE_CONTENT,
    },
    {
      route: { method: 'POST', url: '/notes' },
      status: HttpStatus.CONTENT_TOO_LARGE,
    },
    {
      route: { method: 'POST', url: '/notes' },
      status: HttpStatus.UNPROCESSABLE_CONTENT,
    },
  ])(
    'lists the $status of $route.method $route.url, which takes a body',
    async ({ route, status }) => {
      await expect(describeNoteRoutes()).resolves.toHaveProperty([
        ...operationKeys(route),
        'responses',
        String(status),
      ]);
    },
  );

  it("keeps a route's own description of a shared error", async () => {
    await expect(describeNoteRoutes()).resolves.toHaveProperty(
      [
        ...operationKeys({ method: 'GET', url: '/notes/count' }),
        'responses',
        String(HttpStatus.SERVICE_UNAVAILABLE),
      ],
      expect.objectContaining({
        description: 'How many notes, as of an hour ago.',
        headers: {
          'Retry-After': { $ref: '#/components/headers/Retry-After' },
        },
      }),
    );
  });
});
