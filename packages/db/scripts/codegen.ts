// Regenerates src/schema.ts from the migrations: starts a throwaway Postgres,
// migrates it, and writes the types that kysely-codegen reads from it. Run it
// with `pnpm db:codegen` after adding a migration.
import { startPostgres } from '@dubbddb/testing';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { migrate } from '../src/migrator.ts';

import { generateSchemaTypes, schemaTypesPath } from './schema-types.ts';

const container = await startPostgres();
try {
  const url = container.getConnectionUri();
  await migrate(url);
  await writeFile(schemaTypesPath, await generateSchemaTypes(url));
  process.stdout.write(
    `Wrote ${path.relative(process.cwd(), schemaTypesPath)}.\n`,
  );
} finally {
  await container.stop();
}
