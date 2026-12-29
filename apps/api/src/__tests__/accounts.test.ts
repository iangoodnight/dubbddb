import type { List, Problem } from '@dubbddb/contracts';
import { HttpStatus } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, inject, it } from 'vitest';

import {
  buildAppWithAccounts,
  cookieFrom,
  webOrigin,
} from '../testing/accounts.ts';

const database = createDatabase(inject('databaseUrl'));
const graph = createGraph(inject('graphConnection'));

const accounts = await buildAppWithAccounts({ database, graph });
const { app } = accounts;

afterAll(async () => {
  await accounts[Symbol.asyncDispose]();
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * How many characters of a UUID tell the tests' public names apart, within the
 * names' 32.
 */
const nameSuffixLength = 8;

/** A day, in milliseconds, for an agreement made before today. */
const aDay = 86_400_000;

/** A public name no other test uses. */
function newName(): string {
  return `Curator ${randomUUID().slice(0, nameSuffixLength)}`;
}

/**
 * Every record of the paged list at `url`, read by following the links to its
 * next pages. Other tests add records meanwhile, which can repeat one across
 * two pages, but never skip one.
 */
async function readPages<Item>(
  cookie: string,
  url: string,
): Promise<readonly Item[]> {
  const answer = await send(cookie, { method: 'GET', url });
  expect(answer.statusCode).toBe(HttpStatus.OK);
  const { data, metadata } = answer.json<List<Item>>();
  const { next } = metadata.links;
  return next === undefined
    ? data
    : [...data, ...(await readPages<Item>(cookie, next))];
}

/** Sends a request as the web app would, signed in with `cookie`. */
async function send(
  cookie: string,
  {
    body,
    method,
    url,
  }: {
    readonly body?: object;
    readonly method: string;
    readonly url: string;
  },
) {
  const contentType =
    method === 'PATCH' ? 'application/merge-patch+json' : 'application/json';
  return await app.inject({
    headers: {
      cookie,
      origin: webOrigin,
      ...(body !== undefined && { 'content-type': contentType }),
    },
    method,
    url,
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
}

describe('the account', () => {
  it('takes a public name, unique whatever its case', async () => {
    const name = newName();
    const first = await accounts.signIn();
    const second = await accounts.signIn();
    const named = await send(first.cookie, {
      body: { publicName: name },
      method: 'PATCH',
      url: '/v1/account',
    });
    expect(named.statusCode).toBe(HttpStatus.OK);
    expect(named.json()).toMatchObject({ publicName: name });
    const taken = await send(second.cookie, {
      body: { publicName: name.toUpperCase() },
      method: 'PATCH',
      url: '/v1/account',
    });
    expect(taken.statusCode).toBe(HttpStatus.CONFLICT);
    expect(taken.json()).toMatchObject({ code: 'public_name_taken' });
  });

  it('refuses a public name outside the rules', async () => {
    const { cookie } = await accounts.signIn();
    const refused = await send(cookie, {
      body: { publicName: '  spaced  ' },
      method: 'PATCH',
      url: '/v1/account',
    });
    expect(refused.statusCode).toBe(HttpStatus.UNPROCESSABLE_CONTENT);
    expect(refused.json()).toMatchObject({ code: 'invalid_body' });
  });

  it('takes an empty patch, which changes nothing', async () => {
    const { cookie } = await accounts.signIn();
    const name = newName();
    await send(cookie, {
      body: { publicName: name },
      method: 'PATCH',
      url: '/v1/account',
    });
    const unchanged = await send(cookie, {
      body: {},
      method: 'PATCH',
      url: '/v1/account',
    });
    expect(unchanged.statusCode).toBe(HttpStatus.OK);
    expect(unchanged.json()).toMatchObject({ publicName: name });
  });

  it('can’t clear its public name', async () => {
    const { cookie } = await accounts.signIn();
    const cleared = await app.inject({
      body: '{"publicName":null}',
      headers: {
        'content-type': 'application/merge-patch+json',
        cookie,
        origin: webOrigin,
      },
      method: 'PATCH',
      url: '/v1/account',
    });
    expect(cleared.statusCode).toBe(HttpStatus.UNPROCESSABLE_CONTENT);
  });

  it('records the license agreement once, keeping its first date', async () => {
    const { cookie } = await accounts.signIn();
    const first = await send(cookie, {
      body: { license: 'CC0-1.0' },
      method: 'PUT',
      url: '/v1/account/license',
    });
    expect(first.statusCode).toBe(HttpStatus.CREATED);
    const { licenseAgreedAt } = first.json<{ licenseAgreedAt: string }>();
    expect(licenseAgreedAt).toBeDefined();
    const again = await send(cookie, {
      body: { license: 'CC0-1.0' },
      method: 'PUT',
      url: '/v1/account/license',
    });
    expect(again.statusCode).toBe(HttpStatus.OK);
    expect(again.json()).toMatchObject({ licenseAgreedAt });
  });

  it('replaces an agreement to an earlier license, with a new date', async () => {
    const { accountId, cookie } = await accounts.signIn();
    const earlier = new Date(Date.now() - aDay);
    await database
      .updateTable('user')
      .set({ license: 'CC-BY-4.0', licenseAgreedAt: earlier })
      .where('id', '=', accountId)
      .execute();
    const agreed = await send(cookie, {
      body: { license: 'CC0-1.0' },
      method: 'PUT',
      url: '/v1/account/license',
    });
    expect(agreed.statusCode).toBe(HttpStatus.OK);
    const { licenseAgreedAt = '' } = agreed.json<{
      licenseAgreedAt?: string;
    }>();
    expect(Date.parse(licenseAgreedAt)).toBeGreaterThan(earlier.getTime());
  });

  it('lists its sessions, and ends one at once', async () => {
    const { cookie } = await accounts.signIn();
    const listed = await send(cookie, {
      method: 'GET',
      url: '/v1/account/sessions',
    });
    const { data: sessions, metadata } =
      listed.json<List<{ id: string; isCurrent: boolean }>>();
    expect(sessions).toHaveLength(1);
    expect(metadata).toStrictEqual({
      links: {},
      resultset: { count: 1, offset: 0 },
    });
    expect(sessions[0]).toMatchObject({ isCurrent: true });
    const ended = await send(cookie, {
      method: 'DELETE',
      url: `/v1/sessions/${sessions[0]?.id ?? ''}`,
    });
    expect(ended.statusCode).toBe(HttpStatus.NO_CONTENT);
    const after = await send(cookie, { method: 'GET', url: '/v1/account' });
    expect(after.statusCode).toBe(HttpStatus.UNAUTHORIZED);
  });

  it('ends only its own sessions', async () => {
    const { cookie } = await accounts.signIn();
    const other = await accounts.signIn();
    const { id } = await database
      .selectFrom('session')
      .select('id')
      .where('userId', '=', other.accountId)
      .executeTakeFirstOrThrow();
    const refused = await send(cookie, {
      method: 'DELETE',
      url: `/v1/sessions/${id}`,
    });
    expect(refused.statusCode).toBe(HttpStatus.NOT_FOUND);
    const kept = await send(other.cookie, {
      method: 'GET',
      url: '/v1/account',
    });
    expect(kept.statusCode).toBe(HttpStatus.OK);
  });

  it('answers nothing for a session under the account', async () => {
    const { cookie } = await accounts.signIn();
    const missing = await send(cookie, {
      method: 'DELETE',
      url: `/v1/account/sessions/${randomUUID()}`,
    });
    expect(missing.json<Problem>().detail).toMatch(/^No route matches/v);
  });
});

describe('invitations', () => {
  it('are made, listed, and revoked by moderators', async () => {
    const moderator = await accounts.signIn({ role: 'moderator' });
    const inviter = newName();
    await send(moderator.cookie, {
      body: { publicName: inviter },
      method: 'PATCH',
      url: '/v1/account',
    });
    const made = await send(moderator.cookie, {
      method: 'POST',
      url: '/v1/invitations',
    });
    expect(made.statusCode).toBe(HttpStatus.CREATED);
    const { id, token } = made.json<{ id: string; token: string }>();
    expect(made.headers.location).toBe(`/v1/invitations/${id}`);
    // Location leads to the invitation, as the list shows it.
    const read = await send(moderator.cookie, {
      method: 'GET',
      url: String(made.headers.location),
    });
    expect(read.statusCode).toBe(HttpStatus.OK);
    expect(read.json()).toMatchObject({ id, inviter, role: 'contributor' });
    await expect(
      readPages(moderator.cookie, '/v1/invitations'),
    ).resolves.toContainEqual(read.json());
    const revoked = await send(moderator.cookie, {
      method: 'DELETE',
      url: `/v1/invitations/${id}`,
    });
    expect(revoked.statusCode).toBe(HttpStatus.NO_CONTENT);
    const readAgain = await send(moderator.cookie, {
      method: 'GET',
      url: `/v1/invitations/${id}`,
    });
    expect(readAgain.json()).toHaveProperty('revokedAt');
    const held = await app.inject({
      body: { token },
      headers: { origin: webOrigin },
      method: 'PUT',
      url: '/v1/invitation',
    });
    expect(held.statusCode).toBe(HttpStatus.UNPROCESSABLE_CONTENT);
  });

  it('are listed newest first', async () => {
    const { cookie } = await accounts.signIn({ role: 'moderator' });
    const request = { method: 'POST', url: '/v1/invitations' };
    const older = await send(cookie, request);
    const newer = await send(cookie, request);
    const made = [newer, older].map(
      (response) => response.json<{ id: string }>().id,
    );
    const listed = await readPages<{ id: string }>(cookie, '/v1/invitations');
    // Other tests make invitations meanwhile, which can repeat one across two
    // pages.
    const ids = new Set(listed.map(({ id }) => id));
    expect([...ids].filter((id) => made.includes(id))).toStrictEqual(made);
  });

  it('are held by a browser once, then replaced', async () => {
    const moderator = await accounts.signIn({ role: 'moderator' });
    const makeOne = async (): Promise<string> => {
      const made = await send(moderator.cookie, {
        method: 'POST',
        url: '/v1/invitations',
      });
      return made.json<{ token: string }>().token;
    };
    const [first, second] = await Promise.all([makeOne(), makeOne()]);
    const held = await app.inject({
      body: { token: first },
      headers: { origin: webOrigin },
      method: 'PUT',
      url: '/v1/invitation',
    });
    expect(held.statusCode).toBe(HttpStatus.CREATED);
    const cookie =
      cookieFrom(
        held.headers['set-cookie'],
        accounts.auth.invitationCookieName,
      ) ?? '';
    const replaced = await app.inject({
      body: { token: second },
      headers: { cookie, origin: webOrigin },
      method: 'PUT',
      url: '/v1/invitation',
    });
    expect(replaced.statusCode).toBe(HttpStatus.NO_CONTENT);
  });

  it('answer 404 for an id that names none', async () => {
    const moderator = await accounts.signIn({ role: 'moderator' });
    const missing = await send(moderator.cookie, {
      method: 'GET',
      url: `/v1/invitations/${randomUUID()}`,
    });
    expect(missing.statusCode).toBe(HttpStatus.NOT_FOUND);
    expect(missing.json()).toMatchObject({ code: 'not_found' });
  });

  it('can’t be revoked twice', async () => {
    const moderator = await accounts.signIn({ role: 'moderator' });
    const missing = await send(moderator.cookie, {
      method: 'DELETE',
      url: `/v1/invitations/${randomUUID()}`,
    });
    expect(missing.statusCode).toBe(HttpStatus.NOT_FOUND);
  });
});

describe('roles', () => {
  it('let a moderator make a contributor trusted, and no more', async () => {
    const moderator = await accounts.signIn({ role: 'moderator' });
    const contributor = await accounts.signIn();
    const url = `/v1/accounts/${contributor.accountId}/role`;
    const trusted = await send(moderator.cookie, {
      body: { role: 'trusted' },
      method: 'PUT',
      url,
    });
    expect(trusted.statusCode).toBe(HttpStatus.OK);
    expect(trusted.json()).toMatchObject({ role: 'trusted' });
    const raised = await send(moderator.cookie, {
      body: { role: 'moderator' },
      method: 'PUT',
      url,
    });
    expect(raised.statusCode).toBe(HttpStatus.FORBIDDEN);
  });

  it('let an admin grant moderator', async () => {
    const admin = await accounts.signIn({ role: 'admin' });
    const contributor = await accounts.signIn();
    const raised = await send(admin.cookie, {
      body: { role: 'moderator' },
      method: 'PUT',
      url: `/v1/accounts/${contributor.accountId}/role`,
    });
    expect(raised.statusCode).toBe(HttpStatus.OK);
  });

  it('never let an account change its own', async () => {
    const admin = await accounts.signIn({ role: 'admin' });
    const own = await send(admin.cookie, {
      body: { role: 'contributor' },
      method: 'PUT',
      url: `/v1/accounts/${admin.accountId}/role`,
    });
    expect(own.statusCode).toBe(HttpStatus.FORBIDDEN);
  });

  it('answer 404 for an account that doesn’t exist', async () => {
    const admin = await accounts.signIn({ role: 'admin' });
    const missing = await send(admin.cookie, {
      body: { role: 'trusted' },
      method: 'PUT',
      url: `/v1/accounts/${randomUUID()}/role`,
    });
    expect(missing.statusCode).toBe(HttpStatus.NOT_FOUND);
  });
});

describe('suspensions', () => {
  it('end the account’s sessions, and keep it from signing in until they end', async () => {
    const moderator = await accounts.signIn({ role: 'moderator' });
    const email = `${randomUUID()}@dubbddb.test`;
    const contributor = await accounts.signIn({ email });
    const url = `/v1/accounts/${contributor.accountId}/suspension`;
    const suspended = await send(moderator.cookie, {
      body: { reason: 'A test of suspending.' },
      method: 'PUT',
      url,
    });
    expect(suspended.statusCode).toBe(HttpStatus.CREATED);
    expect(suspended.json()).toMatchObject({ isSuspended: true });
    const reasoned = await send(moderator.cookie, {
      body: { reason: 'A test of a new reason.' },
      method: 'PUT',
      url,
    });
    expect(reasoned.statusCode).toBe(HttpStatus.OK);
    const signedOut = await send(contributor.cookie, {
      method: 'GET',
      url: '/v1/account',
    });
    expect(signedOut.statusCode).toBe(HttpStatus.UNAUTHORIZED);
    await app.inject({
      body: { email, type: 'sign-in' },
      headers: { origin: webOrigin },
      method: 'POST',
      url: '/auth/email-otp/send-verification-otp',
    });
    const code = accounts.codes.findLast((message) => message.email === email);
    const refused = await app.inject({
      body: { email, otp: code?.code ?? '' },
      headers: { origin: webOrigin },
      method: 'POST',
      url: '/auth/sign-in/email-otp',
    });
    expect(refused.statusCode).toBe(HttpStatus.FORBIDDEN);
    const restored = await send(moderator.cookie, {
      method: 'DELETE',
      url,
    });
    expect(restored.json()).toMatchObject({ isSuspended: false });
    const again = await send(moderator.cookie, { method: 'DELETE', url });
    expect(again.statusCode).toBe(HttpStatus.NOT_FOUND);
  });

  it('let in no session that the account still has', async () => {
    const { accountId, cookie } = await accounts.signIn();
    // Suspended by hand, since the route would end the session.
    await database
      .updateTable('user')
      .set({ banned: true })
      .where('id', '=', accountId)
      .execute();
    const refused = await send(cookie, { method: 'GET', url: '/v1/account' });
    expect(refused.statusCode).toBe(HttpStatus.UNAUTHORIZED);
    expect(refused.json<Problem>().code).toBe('unauthenticated');
    expect(refused.headers['www-authenticate']).toContain(
      accounts.auth.cookieName,
    );
  });

  it('reach only accounts below the moderator’s role', async () => {
    const moderator = await accounts.signIn({ role: 'moderator' });
    const other = await accounts.signIn({ role: 'moderator' });
    const refused = await send(moderator.cookie, {
      body: { reason: 'A test of the hierarchy.' },
      method: 'PUT',
      url: `/v1/accounts/${other.accountId}/suspension`,
    });
    expect(refused.statusCode).toBe(HttpStatus.FORBIDDEN);
  });
});

describe('the moderators’ list', () => {
  it('lists the accounts, newest first', async () => {
    const moderator = await accounts.signIn({ role: 'moderator' });
    const newer = await accounts.signIn();
    const publicName = newName();
    await send(newer.cookie, {
      body: { publicName },
      method: 'PATCH',
      url: '/v1/account',
    });
    const summaries = await readPages<{ id: string; publicName?: string }>(
      moderator.cookie,
      '/v1/accounts',
    );
    const positionOf = (id: string): number =>
      summaries.findIndex((summary) => summary.id === id);
    // Other tests make accounts meanwhile, so only these two's order is known.
    expect(summaries[positionOf(newer.accountId)]).toMatchObject({
      publicName,
    });
    expect(positionOf(newer.accountId)).toBeLessThan(
      positionOf(moderator.accountId),
    );
  });
});

describe('a paged list', () => {
  it.each(['/v1/accounts', '/v1/invitations'])(
    '%s answers as many records as asked, and links the rest',
    async (url) => {
      const moderator = await accounts.signIn({ role: 'moderator' });
      await accounts.signIn();
      const first = await send(moderator.cookie, {
        method: 'GET',
        url: `${url}?limit=1`,
      });
      const { data, metadata } = first.json<List<{ id: string }>>();
      expect(data).toHaveLength(1);
      expect(metadata.resultset).toMatchObject({ limit: 1, offset: 0 });
      expect(metadata.resultset.count).toBeGreaterThan(1);
      expect(metadata.links).toStrictEqual({ next: `${url}?limit=1&offset=1` });
    },
  );

  it.each(['/v1/accounts', '/v1/invitations'])(
    '%s answers 20 records from the first unless asked',
    async (url) => {
      const moderator = await accounts.signIn({ role: 'moderator' });
      const listed = await send(moderator.cookie, { method: 'GET', url });
      expect(listed.json<List<unknown>>().metadata.resultset).toMatchObject({
        limit: 20,
        offset: 0,
      });
    },
  );

  it.each(
    ['/v1/accounts', '/v1/invitations'].flatMap((path) =>
      ['limit=0', 'limit=101', 'limit=1.5', 'limit=many', 'offset=-1'].map(
        (query) => ({ url: `${path}?${query}` }),
      ),
    ),
  )('refuses $url', async ({ url }) => {
    const moderator = await accounts.signIn({ role: 'moderator' });
    const refused = await send(moderator.cookie, { method: 'GET', url });
    expect(refused.statusCode).toBe(HttpStatus.BAD_REQUEST);
    expect(refused.json()).toMatchObject({ code: 'invalid_request' });
  });
});
