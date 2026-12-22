import type { Database, Kysely } from '@dubbddb/db';

import { codeKeyPrefix, codeWindow, requestWindow } from './limits.ts';

/**
 * Milliseconds in a second, for Better Auth's windows, which are in seconds.
 */
const millisecondsPerSecond = 1_000;

/**
 * How often the worker sweeps, in milliseconds: every minute, the shortest
 * window a count of requests is kept for.
 */
export const sweepInterval = requestWindow * millisecondsPerSecond;

/**
 * Deletes, as of `now`, what accounts no longer need (ADR 0016): sessions past
 * their end; codes and other sign-in states past theirs; invitations that
 * expired unused, revoked or not; and each count of requests once the window it
 * limits has passed. A used invitation stays, as the record of who invited the
 * account. Deleting is the same however often it runs, so two workers may sweep
 * at once.
 */
export async function sweepExpired(
  database: Kysely<Database>,
  now = new Date(),
): Promise<void> {
  // node-postgres hands a bigint back as text, as Kysely's types say, so the
  // times go as text too, and Postgres reads them as bigints.
  const codesBefore = String(now.getTime() - codeWindow);
  const requestsBefore = String(now.getTime() - sweepInterval);
  await Promise.all([
    database.deleteFrom('session').where('expiresAt', '<', now).execute(),
    database.deleteFrom('verification').where('expiresAt', '<', now).execute(),
    database
      .deleteFrom('invitation')
      // eslint-disable-next-line unicorn/no-null -- SQL's IS NULL takes Kysely's null.
      .where('usedAt', 'is', null)
      .where('expiresAt', '<', now)
      .execute(),
    database
      .deleteFrom('rateLimit')
      .where((eb) =>
        eb.or([
          eb.and([
            eb('key', 'like', `${codeKeyPrefix}%`),
            eb('lastRequest', '<', codesBefore),
          ]),
          eb.and([
            eb('key', 'not like', `${codeKeyPrefix}%`),
            eb('lastRequest', '<', requestsBefore),
          ]),
        ]),
      )
      .execute(),
  ]);
}
