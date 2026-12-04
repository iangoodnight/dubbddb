import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';

import type { DB } from './schema.ts';

/**
The catalog's tables and columns, generated from the migrated schema by
`pnpm db:codegen`.
*/
export type Database = DB;

/**
Connects to Postgres through a connection pool. Call `destroy()` on the
result to close the pool.
*/
export function createDatabase(connectionString: string): Kysely<Database> {
  return new Kysely<Database>({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }),
  });
}
