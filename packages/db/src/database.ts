import { CamelCasePlugin, Kysely, PostgresDialect, sql } from 'kysely';
import { Pool } from 'pg';

import type { DB } from './schema.ts';

/**
 * The catalog's tables and columns, generated from the migrated schema by
 * `pnpm db:codegen`, with camelCase names.
 */
export type Database = DB;

/** How `createDatabase` connects. */
export interface DatabaseOptions {
  /**
   * The most connections the pool holds at once, so that every process on a
   * plan with few connections fits. node-postgres's default, 10, when left out.
   */
  readonly maxConnections?: number | undefined;
}

/**
 * Connects to Postgres through a connection pool. Declare the result with
 * `await using`, or call `destroy()` on it, to close the pool.
 *
 * Postgres names things in snake_case and TypeScript in camelCase (ADR 0008).
 * Kysely's CamelCasePlugin converts the names in queries the builder makes, and
 * the keys of every result row, so `name_language` reads as `nameLanguage`.
 * Hand-written `sql` still uses Postgres's names, though its rows come back
 * camelCased too.
 */
export function createDatabase(
  connectionString: string,
  { maxConnections }: DatabaseOptions = {},
): Kysely<Database> {
  return new Kysely<Database>({
    dialect: new PostgresDialect({
      pool: new Pool({
        connectionString,
        ...(maxConnections !== undefined && { max: maxConnections }),
      }),
    }),
    plugins: [new CamelCasePlugin()],
  });
}

/**
 * Keeps every other transaction from writing to `table` until `transaction`
 * ends, so what it reads there stays true while it writes. Others can still
 * read the table. Postgres refuses the lock outside a transaction.
 */
export async function lockTable(
  transaction: Kysely<Database>,
  table: keyof Database,
): Promise<void> {
  await sql`lock table ${sql.table(table)} in share row exclusive mode`.execute(
    transaction,
  );
}

/** Runs a trivial query, which fails when Postgres doesn't answer. */
export async function pingDatabase(database: Kysely<Database>): Promise<void> {
  await sql`select 1`.execute(database);
}
