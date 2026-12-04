// Regenerates src/schema.ts from the migrations: starts a throwaway Postgres,
// migrates it, and writes the types that kysely-codegen reads from it. Run it
// with `pnpm db:codegen` after adding a migration.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { createDatabase } from '../src/database.ts';
import { migrateToLatest } from '../src/migrator.ts';
import { startPostgres } from '../test/postgres.ts';
import { generateSchemaTypes, schemaTypesPath } from './schema-types.ts';

const container = await startPostgres();
try {
  const url = container.getConnectionUri();
  const database = createDatabase(url);
  try {
    await migrateToLatest(database);
  } finally {
    await database.destroy();
  }
  await writeFile(schemaTypesPath, await generateSchemaTypes(url));
  process.stdout.write(
    `Wrote ${path.relative(process.cwd(), schemaTypesPath)}.\n`,
  );
} finally {
  await container.stop();
}
