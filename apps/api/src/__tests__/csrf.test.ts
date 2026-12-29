import { HttpStatus, problemSchema } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import { isWrite } from '../access.ts';
import {
  buildAppWithAccounts,
  cookieFrom,
  webOrigin,
} from '../testing/accounts.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));

const accounts = await buildAppWithAccounts({
  database,
  graph,
  // The tests may send more requests than a client may make in a minute.
  rateLimit: { max: 10_000, timeWindow: 60_000 },
});
const { app, auth } = accounts;

afterAll(async () => {
  await accounts[Symbol.asyncDispose]();
  await Promise.all([database.destroy(), graph.close()]);
});

/** Two days, in milliseconds, after which a session that's used is renewed. */
const twoDays = 172_800_000;

/**
 * The writes that need no token, since a page posts them as a form, which can't
 * send one (ADR 0028).
 */
const callbacks = ['/auth/callback/discord', '/auth/callback/github'];

/**
 * Every other write that the API serves, with a random id in its path's
 * parameters.
 */
const writes = app
  .accessTable()
  .filter(({ method, url }) => isWrite(method) && !callbacks.includes(url))
  .map(({ method, url }) => ({
    method,
    url: url.replaceAll(':id', () => randomUUID()),
  }));

/**
 * An admin, whose role has every permission, so a `403` in these tests never
 * comes from the role.
 */
const admin = await accounts.signIn({ role: 'admin' });
const adminToken = await tokenFor(admin.cookie);
const another = await accounts.signIn();

/** Each of those writes, with each way for its token to be wrong. */
const writesWithoutTheToken = [
  { headers: {}, how: 'without its token' },
  {
    headers: { 'x-csrf-token': await tokenFor(another.cookie) },
    how: 'with another session’s token',
  },
  {
    headers: { 'x-csrf-token': altered(adminToken) },
    how: 'with a token whose hash is wrong',
  },
].flatMap((wrong) => writes.map((write) => ({ ...wrong, write })));

/** `text` with another first character. */
function altered(text: string): string {
  return `${text.startsWith('A') ? 'B' : 'A'}${text.slice(1)}`;
}

/** What `GET /auth/get-session` answers a page that brings `cookie`. */
async function getSession(cookie: string, origin = webOrigin) {
  return await app.inject({
    headers: { cookie, origin },
    method: 'GET',
    url: '/auth/get-session',
  });
}

/**
 * Sends a write without a body, as a page of the web app does with `cookie`,
 * and with `headers` over its own.
 */
async function send(
  { method, url }: { readonly method: string; readonly url: string },
  cookie: string,
  headers: Readonly<Record<string, string>> = {},
) {
  return await app.inject({
    headers: { cookie, origin: webOrigin, ...headers },
    method,
    url,
  });
}

/** The CSRF token that comes with the session in `cookie`. */
async function tokenFor(cookie: string): Promise<string> {
  const { headers } = await getSession(cookie);
  expect(headers).toHaveProperty('x-csrf-token');
  return String(headers['x-csrf-token']);
}

describe('a write that brings a session', () => {
  it('is any write but the callbacks, under /v1 and /auth alike', () => {
    expect(writes).toContainEqual({ method: 'PATCH', url: '/v1/account' });
    expect(writes).toContainEqual({ method: 'POST', url: '/auth/sign-out' });
  });

  it.each(writesWithoutTheToken)(
    'is refused $how: $write.method $write.url',
    async ({ headers, write }) => {
      const refused = await send(write, admin.cookie, headers);
      const problem = problemSchema.parse(refused.json());
      expect(refused.statusCode).toBe(HttpStatus.FORBIDDEN);
      expect(problem.code).toBe('forbidden');
      expect(problem.detail).toContain('X-CSRF-Token');
    },
  );

  it('is refused without its token when no header says where it comes from', async () => {
    const refused = await app.inject({
      headers: { cookie: admin.cookie },
      method: 'PATCH',
      url: '/v1/account',
    });
    expect(refused.statusCode).toBe(HttpStatus.FORBIDDEN);
    expect(problemSchema.parse(refused.json()).detail).toContain(
      'X-CSRF-Token',
    );
  });

  it.each(writes)(
    'is refused from another site, even with its token: $method $url',
    async (write) => {
      const refused = await send(write, admin.cookie, {
        origin: 'https://elsewhere.example',
        'x-csrf-token': adminToken,
      });
      expect(refused.statusCode).toBe(HttpStatus.FORBIDDEN);
      expect(problemSchema.parse(refused.json()).detail).toContain(
        'another site',
      );
    },
  );

  // With no body, what the route answers next is mostly that one is missing.
  it.each(writes)('goes on with its token: $method $url', async (write) => {
    // An admin of its own, since signing out ends the session.
    const { cookie } = await accounts.signIn({ role: 'admin' });
    const answer = await send(write, cookie, {
      'x-csrf-token': await tokenFor(cookie),
    });
    expect([
      HttpStatus.FORBIDDEN,
      HttpStatus.TOO_MANY_REQUESTS,
      HttpStatus.UNAUTHORIZED,
    ]).not.toContain(answer.statusCode);
  });

  it.each([
    { cookies: `a=b; ${admin.cookie}`, where: 'after another' },
    { cookies: `a=b;${admin.cookie}`, where: 'with no space before it' },
    {
      cookies: ` ${admin.cookie.replace('=', ' =')}`,
      where: 'with spaces around its name',
    },
    {
      cookies: `${admin.cookie}; ${auth.cookieName}=another`,
      where: 'before one of the same name',
    },
  ])(
    'is refused wherever Better Auth finds its cookie: $where',
    async ({ cookies }) => {
      const session = await getSession(cookies);
      expect(session.json()).not.toBeNull();
      expect(session.headers['x-csrf-token']).toBe(adminToken);
      const refused = await send(
        { method: 'POST', url: '/auth/sign-out' },
        cookies,
      );
      expect(refused.statusCode).toBe(HttpStatus.FORBIDDEN);
    },
  );

  it('changes nothing when it’s refused', async () => {
    const { cookie } = await accounts.signIn();
    const refused = await send(
      { method: 'POST', url: '/auth/sign-out' },
      cookie,
    );
    expect(refused.headers['set-cookie']).toBeUndefined();
    const account = await app.inject({
      headers: { cookie },
      method: 'GET',
      url: '/v1/account',
    });
    expect(account.statusCode).toBe(HttpStatus.OK);
  });

  it('gets 401 with its token once the session has ended, and 403 without', async () => {
    const { accountId, cookie } = await accounts.signIn();
    const token = await tokenFor(cookie);
    await database
      .deleteFrom('session')
      .where('userId', '=', accountId)
      .execute();
    const write = { method: 'PATCH', url: '/v1/account' };
    const [withToken, without] = await Promise.all([
      send(write, cookie, { 'x-csrf-token': token }),
      send(write, cookie),
    ]);
    expect(withToken.statusCode).toBe(HttpStatus.UNAUTHORIZED);
    expect(without.statusCode).toBe(HttpStatus.FORBIDDEN);
  });
});

describe('a write that needs no token', () => {
  it('is one that brings no session, whatever other cookie it brings', async () => {
    const answer = await app.inject({
      body: { token: 'no-such-token' },
      headers: {
        cookie: `${auth.invitationCookieName}=an-earlier-one`,
        origin: webOrigin,
      },
      method: 'PUT',
      url: '/v1/invitation',
    });
    expect(problemSchema.parse(answer.json()).code).toBe('unusable_invitation');
  });

  it.each(callbacks)('is the form that a page posts to %s', async (url) => {
    const form = {
      body: 'code=a-code',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        cookie: admin.cookie,
        origin: webOrigin,
      },
      method: 'POST',
      url,
    } as const;
    const taken = await app.inject(form);
    // Without a state, Better Auth sends the browser to a page that says so.
    expect(taken.statusCode).toBe(HttpStatus.SEE_OTHER);
    const refused = await app.inject({
      ...form,
      headers: { ...form.headers, origin: 'https://elsewhere.example' },
    });
    expect(refused.statusCode).toBe(HttpStatus.FORBIDDEN);
  });
});

describe('the token', () => {
  it('stays the same for as long as the session lasts', async () => {
    const { accountId, cookie } = await accounts.signIn();
    const token = await tokenFor(cookie);
    const { expiresAt, updatedAt } = await database
      .selectFrom('session')
      .select(['expiresAt', 'updatedAt'])
      .where('userId', '=', accountId)
      .executeTakeFirstOrThrow();
    await database
      .updateTable('session')
      .set({
        expiresAt: new Date(expiresAt.getTime() - twoDays),
        updatedAt: new Date(updatedAt.getTime() - twoDays),
      })
      .where('userId', '=', accountId)
      .execute();
    const { headers } = await getSession(cookie);
    // Renewed, with the value it had. A new value would need a new token.
    expect(cookieFrom(headers['set-cookie'], auth.cookieName)).toBe(cookie);
    expect(headers['x-csrf-token']).toBe(token);
  });

  it('stays the same when the account moves to another address', async () => {
    const { cookie } = await accounts.signIn();
    const token = await tokenFor(cookie);
    const newEmail = `${randomUUID()}@dubbddb.test`;
    const headers = { cookie, origin: webOrigin, 'x-csrf-token': token };
    await app.inject({
      body: { newEmail },
      headers,
      method: 'POST',
      url: '/auth/email-otp/request-email-change',
    });
    const sent = accounts.codes.findLast(({ email }) => email === newEmail);
    const moved = await app.inject({
      body: { newEmail, otp: sent?.code ?? '' },
      headers,
      method: 'POST',
      url: '/auth/email-otp/change-email',
    });
    expect(moved.statusCode).toBe(HttpStatus.OK);
    const kept =
      cookieFrom(moved.headers['set-cookie'], auth.cookieName) ?? cookie;
    await expect(tokenFor(kept)).resolves.toBe(token);
  });

  it('is new with each sign-in, even to one account', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const first = await accounts.signIn({ email });
    const second = await accounts.signIn({ email });
    expect(second.accountId).toBe(first.accountId);
    await expect(tokenFor(second.cookie)).resolves.not.toBe(
      await tokenFor(first.cookie),
    );
  });

  it('doesn’t come without a session', async () => {
    const { headers } = await getSession('');
    expect(headers).not.toHaveProperty('x-csrf-token');
  });

  it('comes in a header that only the web app’s pages can read', async () => {
    const [ours, theirs] = await Promise.all([
      getSession(admin.cookie),
      getSession(admin.cookie, 'https://elsewhere.example'),
    ]);
    expect(ours.headers['access-control-allow-origin']).toBe(webOrigin);
    expect(ours.headers['access-control-expose-headers']).toContain(
      'X-CSRF-Token',
    );
    expect(theirs.headers).not.toHaveProperty('access-control-allow-origin');
  });

  it('lets a browser whose cookie stopped working sign in again', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const { cookie } = await accounts.signIn({ email });
    // As every cookie is once `AUTH_SECRET` changes. Better Auth leaves it in
    // the browser.
    const unverified = altered(cookie.slice(`${auth.cookieName}=`.length));
    const stale = `${auth.cookieName}=${unverified}`;
    const answer = await getSession(stale);
    expect(answer.json()).toBeNull();
    expect(answer.headers['set-cookie']).toBeUndefined();
    const headers = {
      cookie: stale,
      origin: webOrigin,
      'x-csrf-token': await tokenFor(stale),
    };
    await app.inject({
      body: { email, type: 'sign-in' },
      headers,
      method: 'POST',
      url: '/auth/email-otp/send-verification-otp',
    });
    const sent = accounts.codes.findLast((message) => message.email === email);
    const signedIn = await app.inject({
      body: { email, otp: sent?.code ?? '' },
      headers,
      method: 'POST',
      url: '/auth/sign-in/email-otp',
    });
    expect(signedIn.statusCode).toBe(HttpStatus.OK);
  });

  it('is no signature that Better Auth would take for a cookie’s', async () => {
    // A cookie holds a value and its signature. This sends the value alone, to
    // be handed the signature as its token.
    const { signature = '', value = '' } =
      /^[^=]+=(?<value>[^.]+)\.(?<signature>.+)$/v.exec(
        decodeURIComponent(admin.cookie),
      )?.groups ?? {};
    const signed = Buffer.from(signature, 'base64');
    const token = Buffer.from(
      await tokenFor(`${auth.cookieName}=${value}`),
      'base64url',
    );
    expect(token).toHaveLength(signed.length);
    expect(token).not.toStrictEqual(signed);
  });
});
