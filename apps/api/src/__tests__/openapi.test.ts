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

// Redocly lints the committed document (redocly.yaml). This test makes sure
// that the document it lints is the one the routes describe.
describe('openapi.json', () => {
  it('matches the document generated from the routes', async () => {
    const committed = await readFile(openApiDocumentPath, 'utf8');
    expect(
      committed,
      'The OpenAPI document is out of date. Run `pnpm api:openapi`.',
    ).toBe(await generateOpenApiDocument());
  });
});

/**
 * A note, with a name, so that the document refers to it as a component. It's
 * strict, so Zod writes it closed for requests as well as responses.
 */
const noteSchema = z
  .strictObject({ author: z.object({ name: z.string() }), text: z.string() })
  .meta({ id: 'Note' });

const noteCountSchema = z.object({
  count: z.int(),
  latest: z.object({ text: z.string() }),
});

/**
 * The document that `describeRoutes` makes for two routes: one that takes a
 * note and answers with it, and one whose response schema has no name.
 */
async function describeNoteRoutes(): Promise<unknown> {
  const app = Fastify().withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  await describeRoutes(app, { version: '0.0.0' });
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
    (request) => request.body,
  );
  app.get(
    '/notes/count',
    {
      schema: {
        response: {
          [HttpStatus.OK]: jsonResponse('How many notes.', noteCountSchema),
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
});
