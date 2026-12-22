import { createDatabase } from '@dubbddb/db';
import { createHash, randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { codeKeyPrefix, codeWindow } from '../limits.ts';
import { sweepExpired, sweepInterval } from '../sweep.ts';

const database = createDatabase(inject('databaseUrl'));

afterAll(async () => {
  await database.destroy();
});

/** Spans of time around the sweep's `now`, in milliseconds. */
const aSecond = 1_000;
const anHour = 3_600_000;

const now = new Date();

/** The time `offset` milliseconds from `now`: earlier when negative. */
function fromNow(offset: number): Date {
  return new Date(now.getTime() + offset);
}

/**
 * A token's hash that no other test uses, as the invitation table keeps them.
 */
function newTokenHash(): string {
  return createHash('sha256').update(randomUUID()).digest('hex');
}

describe('sweepExpired', () => {
  it('deletes sessions and codes past their end, and keeps the rest', async () => {
    const { id: userId } = await database
      .insertInto('user')
      .values({ email: `${randomUUID()}@dubbddb.test`, name: '' })
      .returning('id')
      .executeTakeFirstOrThrow();
    const sessions = await database
      .insertInto('session')
      .values([
        { expiresAt: fromNow(-aSecond), token: randomUUID(), userId },
        { expiresAt: fromNow(anHour), token: randomUUID(), userId },
      ])
      .returning('id')
      .execute();
    const codes = await database
      .insertInto('verification')
      .values([
        { expiresAt: fromNow(-aSecond), identifier: randomUUID(), value: '' },
        { expiresAt: fromNow(anHour), identifier: randomUUID(), value: '' },
      ])
      .returning('id')
      .execute();
    await sweepExpired(database, now);
    const sessionsLeft = await database
      .selectFrom('session')
      .select('id')
      .where(
        'id',
        'in',
        sessions.map(({ id }) => id),
      )
      .execute();
    const codesLeft = await database
      .selectFrom('verification')
      .select('id')
      .where(
        'id',
        'in',
        codes.map(({ id }) => id),
      )
      .execute();
    expect(sessionsLeft).toStrictEqual([sessions[1]]);
    expect(codesLeft).toStrictEqual([codes[1]]);
  });

  it('deletes invitations that expired unused, and keeps used ones', async () => {
    const expired = {
      createdAt: fromNow(-anHour - anHour),
      expiresAt: fromNow(-anHour),
    };
    const swept = [
      { ...expired, tokenHash: newTokenHash() },
      { ...expired, revokedAt: fromNow(-anHour), tokenHash: newTokenHash() },
    ];
    const kept = [
      { ...expired, tokenHash: newTokenHash(), usedAt: fromNow(-anHour) },
      { expiresAt: fromNow(anHour), tokenHash: newTokenHash() },
    ];
    await database
      .insertInto('invitation')
      .values([...swept, ...kept])
      .execute();
    await sweepExpired(database, now);
    const left = await database
      .selectFrom('invitation')
      .select('tokenHash')
      .where(
        'tokenHash',
        'in',
        [...swept, ...kept].map(({ tokenHash }) => tokenHash),
      )
      .execute();
    expect(new Set(left.map(({ tokenHash }) => tokenHash))).toStrictEqual(
      new Set(kept.map(({ tokenHash }) => tokenHash)),
    );
  });

  it('deletes each count of requests once the window it limits has passed', async () => {
    const swept = [
      {
        key: `${codeKeyPrefix}${randomUUID()}`,
        lastRequest: now.getTime() - codeWindow - aSecond,
      },
      {
        key: `${randomUUID()}|/sign-in/email-otp`,
        lastRequest: now.getTime() - sweepInterval - aSecond,
      },
    ];
    const kept = [
      {
        key: `${codeKeyPrefix}${randomUUID()}`,
        lastRequest: now.getTime() - codeWindow + aSecond,
      },
      {
        key: `${randomUUID()}|/sign-in/email-otp`,
        lastRequest: now.getTime() - sweepInterval + aSecond,
      },
    ];
    await database
      .insertInto('rateLimit')
      .values([...swept, ...kept].map((row) => ({ ...row, count: 1 })))
      .execute();
    await sweepExpired(database, now);
    const left = await database
      .selectFrom('rateLimit')
      .select('key')
      .where(
        'key',
        'in',
        [...swept, ...kept].map(({ key }) => key),
      )
      .execute();
    expect(new Set(left.map(({ key }) => key))).toStrictEqual(
      new Set(kept.map(({ key }) => key)),
    );
  });
});
