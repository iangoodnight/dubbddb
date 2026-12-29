import { HttpStatus } from '@dubbddb/contracts';
import { createDatabase } from '@dubbddb/db';
import { createGraph } from '@dubbddb/graph';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { randomInt, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';

import { createInvitation } from '../invitations.ts';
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
  providers: {
    discord: { clientId: 'a-client-id', clientSecret: 'a-client-secret' },
    github: { clientId: 'a-client-id', clientSecret: 'a-client-secret' },
  },
});
const { app } = accounts;

/** The largest id the tests give an account at a provider. */
const largestAccountId = 2_147_483_647;

/** How long the tests' invitations work, in milliseconds: an hour. */
const invitationLifetime = 3_600_000;

/** How long a test waits for a request to reach a lock, in milliseconds. */
const lockTimeout = 10_000;

/**
 * Stand-ins for GitHub's endpoints, which Better Auth calls once GitHub sends
 * someone back: the token, the profile, and the addresses. Requests to anything
 * else, such as the databases, pass through.
 */
const github = setupServer(
  http.post('https://github.com/login/oauth/access_token', () =>
    HttpResponse.json({
      access_token: 'a-token-dubbddb-never-keeps',
      scope: 'user:email',
      token_type: 'bearer',
    }),
  ),
  http.post('https://discord.com/api/oauth2/token', () =>
    HttpResponse.json({
      access_token: 'a-token-dubbddb-never-keeps',
      scope: 'identify email',
      token_type: 'Bearer',
    }),
  ),
);

beforeAll(() => {
  github.listen({ onUnhandledFrame: 'bypass' });
});

afterAll(async () => {
  github.close();
  await accounts[Symbol.asyncDispose]();
  await Promise.all([database.destroy(), graph.close()]);
});

/**
 * The provider and what it says of the person: their primary address, and
 * whether it has verified it.
 */
interface ProviderSignIn {
  readonly email: string;
  readonly hasInvitation?: boolean;
  readonly id?: number;
  readonly isVerified: boolean;
  readonly provider: 'discord' | 'github';
}

/**
 * Stands in for `provider`'s profile of the person, as it answers once someone
 * comes back from signing in there.
 */
function answerProfile({
  email,
  id = randomInt(largestAccountId),
  isVerified,
  provider,
}: ProviderSignIn): void {
  github.use(
    ...(provider === 'github'
      ? [
          http.get('https://api.github.com/user', () =>
            HttpResponse.json({
              avatar_url: 'https://avatars.example.test/ada.png',
              id,
              login: 'ada-example',
              name: 'Ada Example',
            }),
          ),
          http.get('https://api.github.com/user/emails', () =>
            HttpResponse.json([{ email, primary: true, verified: isVerified }]),
          ),
        ]
      : [
          http.get('https://discord.com/api/users/@me', () =>
            HttpResponse.json({
              avatar: 'a1b2c3',
              email,
              global_name: 'Ada Example',
              id: String(id),
              username: 'ada-example',
              verified: isVerified,
            }),
          ),
        ]),
  );
}

/**
 * The cookie that brings a new invitation, held the way the invitation page
 * holds it.
 */
async function heldInvitation(): Promise<string> {
  const { token } = await createInvitation(database, {
    lifetime: invitationLifetime,
    role: 'contributor',
  });
  const held = await app.inject({
    body: { token },
    headers: { origin: webOrigin },
    method: 'PUT',
    url: '/v1/invitation',
  });
  return cookieFrom(held.headers['set-cookie'], 'dubbddb.invitation') ?? '';
}

/**
 * Whether a request waits for a lock that the connection whose process id is
 * `holder` has. Other tests' requests, to the same database, don't count.
 */
async function isWaitedFor(holder: number): Promise<boolean> {
  const connections = await database
    .$extendTables<{ pgStatActivity: { readonly pid: number } }>()
    .selectFrom('pgStatActivity')
    .select(({ fn }) =>
      fn<readonly number[]>('pg_blocking_pids', ['pid']).as('blockers'),
    )
    .execute();
  return connections.some(({ blockers }) => blockers.includes(holder));
}

/**
 * Asks `url` to send a browser with `cookie` to a provider. Returns the
 * browser's cookies after that, and the state that the provider sends back.
 */
async function leaveFor(
  provider: ProviderSignIn['provider'],
  url: '/auth/link-social' | '/auth/sign-in/social',
  cookie: string,
): Promise<{ readonly cookies: string; readonly state: string }> {
  const started = await app.inject({
    body: {
      callbackURL: `${webOrigin}/welcome`,
      errorCallbackURL: `${webOrigin}/sign-in`,
      provider,
    },
    headers: accounts.headersFor(cookie),
    method: 'POST',
    url,
  });
  const { searchParams } = new URL(started.json<{ url: string }>().url);
  const cookies = [started.headers['set-cookie'] ?? []]
    .flat()
    .map((each) => each.split(';', 1)[0]);
  return {
    cookies: [cookie, ...cookies].join('; '),
    state: searchParams.get('state') ?? '',
  };
}

/** The providers linked to the account whose id is `accountId`. */
async function providersOf(accountId: string): Promise<readonly string[]> {
  const rows = await database
    .selectFrom('account')
    .select('providerId')
    .where('userId', '=', accountId)
    .execute();
  return rows.map(({ providerId }) => providerId);
}

/** Where a refused sign-in sends the person back to, and the error it names. */
function refusalOf(location = ''): {
  readonly error?: string;
  readonly path: string;
} {
  const url = new URL(location);
  const error = url.searchParams.get('error') ?? undefined;
  return { ...(error !== undefined && { error }), path: url.pathname };
}

/**
 * Comes back from `provider` in a browser with `cookies`: the web app's page
 * posts what the provider sent, as a form, to the API. Returns the answer.
 */
async function returnFrom(
  provider: ProviderSignIn['provider'],
  { cookies, state }: { readonly cookies: string; readonly state: string },
) {
  return await app.inject({
    body: new URLSearchParams({ code: 'a-code', state }).toString(),
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      cookie: cookies,
      origin: webOrigin,
    },
    method: 'POST',
    url: `/auth/callback/${provider}`,
  });
}

/**
 * Signs in through a provider, from the sign-in request to the provider sending
 * the person back. Returns the answer to what the web app's page then posts.
 */
async function signInWith(signIn: ProviderSignIn) {
  answerProfile(signIn);
  const { hasInvitation = true, provider } = signIn;
  const invitation = hasInvitation ? await heldInvitation() : '';
  return await returnFrom(
    provider,
    await leaveFor(provider, '/auth/sign-in/social', invitation),
  );
}

describe('signing in with GitHub', () => {
  it('asks GitHub for the account’s addresses alone', async () => {
    const started = await app.inject({
      body: { callbackURL: `${webOrigin}/welcome`, provider: 'github' },
      headers: { origin: webOrigin },
      method: 'POST',
      url: '/auth/sign-in/social',
    });
    const { searchParams } = new URL(started.json<{ url: string }>().url);
    expect(searchParams.get('scope')).toBe('user:email');
    // GitHub sends the person back to the web app's page (ADR 0025).
    expect(searchParams.get('redirect_uri')).toBe(
      `${webOrigin}/sign-in/callback/github`,
    );
  });

  it('makes an account from a verified address, keeping no token, name, or picture', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const callback = await signInWith({
      email,
      isVerified: true,
      provider: 'github',
    });
    expect(callback.statusCode).toBe(HttpStatus.SEE_OTHER);
    expect(callback.headers.location).toBe(`${webOrigin}/welcome`);
    expect(
      cookieFrom(callback.headers['set-cookie'], accounts.auth.cookieName),
    ).toBeDefined();
    const account = await database
      .selectFrom('user')
      .innerJoin('account', 'account.userId', 'user.id')
      .select([
        'account.accessToken',
        'account.providerId',
        'user.image',
        'user.name',
      ])
      .where('user.email', '=', email)
      .executeTakeFirstOrThrow();
    expect(account.providerId).toBe('github');
    expect(account.accessToken).toBeNull();
    expect(account.image).toBeNull();
    expect(account.name).toBe('');
  });

  it('refuses an address GitHub hasn’t verified, before anything is written', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const callback = await signInWith({
      email,
      isVerified: false,
      provider: 'github',
    });
    expect(callback.statusCode).toBe(HttpStatus.SEE_OTHER);
    expect(refusalOf(callback.headers.location)).toStrictEqual({
      error: 'email_not_verified',
      path: '/sign-in',
    });
    const made = await database
      .selectFrom('user')
      .select('id')
      .where('email', '=', email)
      .executeTakeFirst();
    expect(made).toBeUndefined();
  });
});

describe('signing in with a provider', () => {
  it('refuses someone without an invitation', async () => {
    const callback = await signInWith({
      email: `${randomUUID()}@dubbddb.test`,
      hasInvitation: false,
      isVerified: true,
      provider: 'github',
    });
    expect(refusalOf(callback.headers.location)).toStrictEqual({
      error: 'invitation_required',
      path: '/sign-in',
    });
  });

  it('makes an account through Discord, keeping no picture', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const callback = await signInWith({
      email,
      isVerified: true,
      provider: 'discord',
    });
    expect(callback.headers.location).toBe(`${webOrigin}/welcome`);
    const account = await database
      .selectFrom('user')
      .select('image')
      .where('email', '=', email)
      .executeTakeFirstOrThrow();
    expect(account.image).toBeNull();
  });

  it('lets a returning person in again, with no invitation', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const id = randomInt(largestAccountId);
    await signInWith({ email, id, isVerified: true, provider: 'github' });
    const again = await signInWith({
      email,
      hasInvitation: false,
      id,
      isVerified: true,
      provider: 'github',
    });
    expect(again.headers.location).toBe(`${webOrigin}/welcome`);
    expect(
      cookieFrom(again.headers['set-cookie'], accounts.auth.cookieName),
    ).toBeDefined();
  });

  it('refuses an account that is suspended meanwhile', async () => {
    const person = {
      email: `${randomUUID()}@dubbddb.test`,
      id: randomInt(largestAccountId),
      isVerified: true,
      provider: 'github',
    } as const;
    await signInWith(person);
    const { sent } = await database
      .transaction()
      .execute(async (transaction) => {
        // What the moderators' route does, held open until the sign-in waits
        // for it.
        const { holder } = await transaction
          .selectFrom('user')
          .select(({ fn }) => fn<number>('pg_backend_pid').as('holder'))
          .where('email', '=', person.email)
          .forUpdate()
          .executeTakeFirstOrThrow();
        await transaction
          .updateTable('user')
          .set({ banned: true })
          .where('email', '=', person.email)
          .execute();
        const signingIn = signInWith({ ...person, hasInvitation: false });
        await vi.waitFor(
          async () => {
            await expect(isWaitedFor(holder)).resolves.toBe(true);
          },
          { timeout: lockTimeout },
        );
        // Wrapped, since the transaction would wait for a bare promise, and
        // the sign-in waits for the transaction.
        return { sent: signingIn };
      });
    const refused = await sent;
    expect(refusalOf(refused.headers.location)).toStrictEqual({
      error: 'BANNED_USER',
      path: '/sign-in',
    });
    expect(
      cookieFrom(refused.headers['set-cookie'], accounts.auth.cookieName),
    ).toBeUndefined();
  });
});

describe('Better Auth’s warnings and errors', () => {
  it('reach the log the API gives, and not the console', async () => {
    const lines: string[] = [];
    await using logged = await buildAppWithAccounts({
      database,
      graph,
      log: (level, message) => {
        lines.push(`${level}: ${message}`);
      },
      providers: {
        github: { clientId: 'a-client-id', clientSecret: 'a-client-secret' },
      },
    });
    // A callback without the state its sign-in began with.
    await logged.app.inject({
      body: 'code=a-code',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: webOrigin,
      },
      method: 'POST',
      url: '/auth/callback/github',
    });
    expect(
      lines.some((line) => line.startsWith('error: State not found')),
    ).toBe(true);
  });
});

// The callbacks take no CSRF token, since a form can't send one. What keeps
// another site from using them is the state (ADR 0028).
describe('linking a provider to the account signed in', () => {
  it('needs no CSRF token on the callback, which brings the session', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const { accountId, cookie } = await accounts.signIn({ email });
    answerProfile({ email, isVerified: true, provider: 'github' });
    const linked = await returnFrom(
      'github',
      await leaveFor('github', '/auth/link-social', cookie),
    );
    expect(linked.headers.location).toBe(`${webOrigin}/welcome`);
    await expect(providersOf(accountId)).resolves.toStrictEqual(['github']);
  });

  it('links to the account that asked, whoever is signed in by the callback', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const asked = await accounts.signIn({ email });
    const another = await accounts.signIn();
    answerProfile({ email, isVerified: true, provider: 'github' });
    const { cookies, state } = await leaveFor(
      'github',
      '/auth/link-social',
      asked.cookie,
    );
    await returnFrom('github', {
      cookies: cookies.replace(asked.cookie, () => another.cookie),
      state,
    });
    await expect(providersOf(asked.accountId)).resolves.toStrictEqual([
      'github',
    ]);
    await expect(providersOf(another.accountId)).resolves.toStrictEqual([]);
  });

  it('links nothing in a browser other than the one that asked', async () => {
    const email = `${randomUUID()}@dubbddb.test`;
    const asked = await accounts.signIn({ email });
    const another = await accounts.signIn();
    answerProfile({ email, isVerified: true, provider: 'github' });
    const { state } = await leaveFor(
      'github',
      '/auth/link-social',
      asked.cookie,
    );
    const refused = await returnFrom('github', {
      cookies: another.cookie,
      state,
    });
    expect(refusalOf(refused.headers.location).error).toBe('state_mismatch');
    await expect(providersOf(asked.accountId)).resolves.toStrictEqual([]);
    await expect(providersOf(another.accountId)).resolves.toStrictEqual([]);
  });
});

describe('the callback', () => {
  it('signs in on POST alone, so a GET of it does nothing', async () => {
    const answer = await app.inject({
      method: 'GET',
      url: '/auth/callback/github?code=a-code&state=a-state',
    });
    expect(answer.statusCode).toBe(HttpStatus.METHOD_NOT_ALLOWED);
    expect(answer.headers.allow).toBe('POST, OPTIONS');
  });

  it('takes a form only there, and JSON as every route does', async () => {
    const form = await app.inject({
      body: 'reason=a-form',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: webOrigin,
      },
      method: 'POST',
      url: '/auth/sign-out',
    });
    expect(form.statusCode).toBe(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
  });
});
