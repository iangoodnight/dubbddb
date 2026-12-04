import { type Kysely, sql } from 'kysely';

import type { Database } from '../src/database.ts';

/**
Runs the checks deferred to commit now, and every later one immediately.
*/
export async function checkDeferredConstraints(
  transaction: Kysely<Database>,
): Promise<void> {
  await sql`set constraints all immediate`.execute(transaction);
}

/**
Runs `body` in a transaction on `database` and rolls it back, so a test leaves
no rows behind.
*/
export async function rolledBack(
  database: Kysely<Database>,
  body: (transaction: Kysely<Database>) => Promise<void>,
): Promise<void> {
  const transaction = await database.startTransaction().execute();
  try {
    await body(transaction);
  } finally {
    await transaction.rollback().execute();
  }
}
