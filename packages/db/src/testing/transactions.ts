import type { Kysely } from 'kysely';
import { sql } from 'kysely';

import type { Database } from '../database.ts';

/** Runs the checks deferred to commit now, and every later one immediately. */
export async function checkDeferredConstraints(
  transaction: Kysely<Database>,
): Promise<void> {
  await sql`set constraints all immediate`.execute(transaction);
}

/**
 * Runs `body` in a transaction on `database` and rolls it back, so a test
 * leaves no rows behind. Returns what `body` returns.
 */
export async function rolledBack<Result>(
  database: Kysely<Database>,
  body: (transaction: Kysely<Database>) => Promise<Result>,
): Promise<Result> {
  const transaction = await database.startTransaction().execute();
  try {
    return await body(transaction);
  } finally {
    await transaction.rollback().execute();
  }
}
