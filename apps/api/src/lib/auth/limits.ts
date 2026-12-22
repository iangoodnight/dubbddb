import type { Database, Kysely } from '@dubbddb/db';

/**
 * The window over which Better Auth counts the requests from one address to its
 * routes, in seconds: a minute, from the last request (ADR 0016).
 */
export const requestWindow = 60;

/** How many codes one address may be sent in `codeWindow` (ADR 0016). */
const codesPerAddress = 3;

/**
 * The window that `codesPerAddress` counts over, in milliseconds: 10 minutes,
 * from the last request.
 */
export const codeWindow = 600_000;

/**
 * What begins the key of each count of codes in the rate_limit table, which
 * sets them apart from Better Auth's own counts.
 */
export const codeKeyPrefix = 'code:';

/**
 * Counts a request for a code to the address whose keyed hash is `addressKey`,
 * and returns whether a code may be sent: whether the count is within the
 * address's limit. The count lives in Better
 * Auth's rate_limit table, under a key of its own, so every API machine shares
 * it; it starts again once `codeWindow` passes without a request.
 */
export async function canSendCode(
  database: Kysely<Database>,
  addressKey: string,
): Promise<boolean> {
  const now = Date.now();
  const { count } = await database
    .insertInto('rateLimit')
    .values({
      count: 1,
      key: `${codeKeyPrefix}${addressKey}`,
      lastRequest: now,
    })
    .onConflict((conflict) =>
      conflict.column('key').doUpdateSet((update) => ({
        count: update
          .case()
          .when('rateLimit.lastRequest', '<', now - codeWindow)
          .then(1)
          .else(update('rateLimit.count', '+', 1))
          .end(),
        lastRequest: now,
      })),
    )
    .returning('count')
    .executeTakeFirstOrThrow();
  return count <= codesPerAddress;
}
