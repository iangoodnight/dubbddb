import { readFile } from 'node:fs/promises';
import { describe, expect, inject, it } from 'vitest';

import {
  generateSchemaTypes,
  schemaTypesPath,
} from '../scripts/schema-types.ts';

describe('src/schema.ts', () => {
  it('matches the types generated from the migrated schema', async () => {
    const generated = await generateSchemaTypes(inject('databaseUrl'));
    const committed = await readFile(schemaTypesPath, 'utf8');
    expect(
      committed,
      'The schema types are out of date. Run `pnpm db:codegen`.',
    ).toBe(generated);
  });
});
