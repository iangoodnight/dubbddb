import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import {
  generateOpenApiDocument,
  openApiDocumentPath,
} from '../scripts/openapi-document.ts';

const responseSchema = z.object({ description: z.string() });

/**
What the conventions ask of every operation in the document.
*/
const operationSchema = z.object({
  description: z.string().min(1),
  operationId: z.string().min(1),
  responses: z.record(z.string(), responseSchema),
  summary: z.string().min(1),
  tags: z.array(z.string()).min(1),
});

const methodsSchema = z.record(z.string(), operationSchema);

const tagSchema = z.object({ description: z.string(), name: z.string() });

const documentSchema = z.object({
  paths: z.record(z.string(), methodsSchema),
  tags: z.array(tagSchema),
});

const committed = await readFile(openApiDocumentPath, 'utf8');

/**
The committed document, checked against `documentSchema`, and its operations.
*/
function parseDocument() {
  const document = documentSchema.parse(JSON.parse(committed));
  const operations = Object.values(document.paths).flatMap((methods) =>
    Object.values(methods),
  );
  return { document, operations };
}

describe('openapi.json', () => {
  it('matches the document generated from the routes', async () => {
    expect(
      committed,
      'The OpenAPI document is out of date. Run `pnpm api:openapi`.',
    ).toBe(await generateOpenApiDocument());
  });

  it('names, summarizes, describes, and tags every operation', () => {
    expect(parseDocument).not.toThrow();
  });

  it('gives each operation its own operationId', () => {
    const { operations } = parseDocument();
    const operationIds = operations.map(({ operationId }) => operationId);
    expect(new Set(operationIds).size).toBe(operationIds.length);
  });

  it('lists each operation under tags that the document describes', () => {
    const { document, operations } = parseDocument();
    const described = document.tags.map(({ name }) => name);
    const used = operations.flatMap(({ tags }) => tags);
    for (const tag of used) {
      expect(described).toContain(tag);
    }
  });

  it("describes every response instead of leaving Fastify's placeholder", () => {
    const { operations } = parseDocument();
    const descriptions = operations.flatMap(({ responses }) =>
      Object.values(responses).map(({ description }) => description),
    );
    expect(descriptions).not.toContain('Default Response');
  });
});
