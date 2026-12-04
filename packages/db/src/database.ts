import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';

// The catalog has no tables until its first migration. Once it does, types
// generated from the schema describe them, and this returns a typed client.

/**
Connects to Postgres through a connection pool. Call `destroy()` on the
result to close the pool.
*/
export function createDatabase(connectionString: string): Kysely<unknown> {
  return new Kysely<unknown>({
    dialect: new PostgresDialect({ pool: new Pool({ connectionString }) }),
  });
}
