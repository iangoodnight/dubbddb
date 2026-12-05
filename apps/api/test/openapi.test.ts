import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';

import {
  generateOpenApiDocument,
  openApiDocumentPath,
} from '../scripts/openapi-document.ts';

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
