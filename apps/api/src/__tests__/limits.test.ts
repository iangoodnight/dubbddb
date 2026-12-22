import { HttpStatus } from '@dubbddb/contracts';
import { createDatabase, inOrder } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { addressHeader } from '../lib/auth/auth.ts';
import type { AppWithAccounts } from '../testing/accounts.ts';
import { buildAppWithAccounts, webOrigin } from '../testing/accounts.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));

/** Each app this file builds, closed when it's done. */
const apps: AppWithAccounts[] = [];

afterAll(async () => {
  await Promise.all(
    apps.map(async (each) => {
      await each[Symbol.asyncDispose]();
    }),
  );
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * How many sign-ins, or requests for a code, one reader may make in a minute,
 * and how many codes one address may be sent in 10 minutes (ADR 0016).
 */
const perMinute = 3;
const codesPerAddress = 3;

/**
 * An address for a reader of its own, in a block kept for documentation, so
 * each reader's counts stay apart. IPv4, since the limits count an IPv6 address
 * by its first half, which every address in the documentation block shares.
 */
const newReader = (() => {
  let readers = 0;
  return (): string => {
    readers += 1;
    return `203.0.113.${String(readers)}`;
  };
})();

/** An app whose limits count the address in `fly-client-ip`, as on Fly.io. */
async function appWithLimits(): Promise<AppWithAccounts> {
  const built = await buildAppWithAccounts({
    database,
    graph,
    limits: true,
    readers: { clientAddressHeader: 'fly-client-ip' },
  });
  apps.push(built);
  return built;
}

describe('the limits on signing in', () => {
  it('answer a burst of sign-ins from one reader with 429', async () => {
    const { app } = await appWithLimits();
    const reader = newReader();
    const emails = Array.from(
      { length: perMinute + 1 },
      () => `${randomUUID()}@dubbddb.test`,
    );
    const answers: { retryAfter?: unknown; status: number }[] = [];
    // One after another, as a burst comes.
    await inOrder(emails, async (email) => {
      const answer = await app.inject({
        body: { email, otp: '00000000' },
        headers: { 'fly-client-ip': reader, origin: webOrigin },
        method: 'POST',
        url: '/auth/sign-in/email-otp',
      });
      answers.push({
        retryAfter: answer.headers['retry-after'],
        status: answer.statusCode,
      });
    });
    expect(
      answers.slice(0, perMinute).map(({ status }) => status),
    ).not.toContain(HttpStatus.TOO_MANY_REQUESTS);
    const refused = answers.at(-1);
    expect(refused?.status).toBe(HttpStatus.TOO_MANY_REQUESTS);
    // Whole seconds before the next try (RFC 9110, 10.2.3).
    expect(String(refused?.retryAfter)).toMatch(/^\d+$/v);
  });

  it('count the address the API finds, never one a client claims', async () => {
    const { app } = await appWithLimits();
    const reader = newReader();
    const statuses: number[] = [];
    // One after another, each claiming another address.
    await inOrder(
      Array.from({ length: perMinute + 1 }, () => newReader()),
      async (claimed) => {
        const answer = await app.inject({
          body: { email: `${randomUUID()}@dubbddb.test`, otp: '00000000' },
          headers: {
            [addressHeader]: claimed,
            'fly-client-ip': reader,
            origin: webOrigin,
          },
          method: 'POST',
          url: '/auth/sign-in/email-otp',
        });
        statuses.push(answer.statusCode);
      },
    );
    expect(statuses.at(-1)).toBe(HttpStatus.TOO_MANY_REQUESTS);
  });

  it('count each reader apart', async () => {
    const { app } = await appWithLimits();
    const answers = await Promise.all(
      Array.from(
        { length: perMinute + 1 },
        async () =>
          await app.inject({
            body: { email: `${randomUUID()}@dubbddb.test`, otp: '00000000' },
            headers: { 'fly-client-ip': newReader(), origin: webOrigin },
            method: 'POST',
            url: '/auth/sign-in/email-otp',
          }),
      ),
    );
    expect(answers.map(({ statusCode }) => statusCode)).not.toContain(
      HttpStatus.TOO_MANY_REQUESTS,
    );
  });
});

describe('the limit on codes for one address', () => {
  it('answers the request past it with 429, whoever asks', async () => {
    const accounts = await buildAppWithAccounts({ database, graph });
    apps.push(accounts);
    const email = `${randomUUID()}@dubbddb.test`;
    await accounts.signIn({ email });
    const requests = Array.from(
      { length: codesPerAddress },
      async () =>
        await accounts.app.inject({
          body: { email, type: 'sign-in' },
          headers: { origin: webOrigin },
          method: 'POST',
          url: '/auth/email-otp/send-verification-otp',
        }),
    );
    const answers = await Promise.all(requests);
    // signIn asked for one code already, so these three pass the limit.
    expect(answers.map(({ statusCode }) => statusCode)).toContain(
      HttpStatus.TOO_MANY_REQUESTS,
    );
  });
});

describe('the session cookie over HTTPS', () => {
  it('takes __Host-, Secure, and no Domain', async () => {
    const accounts = await buildAppWithAccounts({
      baseUrl: 'https://api.dubbddb.test',
      database,
      graph,
    });
    apps.push(accounts);
    expect(accounts.auth.cookieName).toBe('__Host-dubbddb.session');
    const { cookie } = await accounts.signIn();
    expect(cookie).toMatch(/^__Host-dubbddb\.session=/v);
    const answer = await accounts.app.inject({
      headers: { cookie },
      method: 'GET',
      url: '/auth/get-session',
    });
    expect(answer.statusCode).toBe(HttpStatus.OK);
  });
});
