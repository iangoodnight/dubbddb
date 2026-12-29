import type { Database, Kysely } from '@dubbddb/db';
import type { Driver } from '@dubbddb/graph';
import { randomBytes, randomUUID } from 'node:crypto';

import type { App, AppOptions } from '../app.ts';
import { buildApp } from '../app.ts';
import { csrfTokenHeader } from '../csrf.ts';
import { createInvitation, invitationStore } from '../invitations.ts';
import type { Role } from '../lib/auth/access.ts';
import type { Auth, AuthOptions, CodeMessage } from '../lib/auth/auth.ts';
import { createAuth } from '../lib/auth/auth.ts';
import type { ReaderOptions } from '../readers.ts';

/** The web app's origin in the tests, whose pages may call the API. */
export const webOrigin = 'http://localhost:5173';

/** How long the tests' invitations work, in milliseconds: an hour. */
const invitationLifetime = 3_600_000;

/**
 * How many random bytes the tests' secret holds, as `openssl rand -base64 32`
 * makes one.
 */
const secretBytes = 32;

/** An app that serves accounts, with what a test needs to sign in to it. */
export interface AppWithAccounts extends Readonly<AsyncDisposable> {
  readonly app: App;
  readonly auth: Auth;
  /** Every code the app sent, newest last, in place of email. */
  readonly codes: readonly CodeMessage[];
  /**
   * The headers that the web app sends with `cookie`, a `Cookie` header such as
   * `signIn` returns: its own origin, and the CSRF token of the session in it,
   * if there is one, which every write needs (ADR 0028).
   */
  readonly headersFor: (cookie: string) => Readonly<Record<string, string>>;
  /**
   * Signs a new account in, through an invitation and an emailed code, and
   * returns the `Cookie` header that carries its session.
   */
  readonly signIn: (options?: {
    readonly email?: string;
    readonly role?: Role;
  }) => Promise<{ readonly accountId: string; readonly cookie: string }>;
}

/**
 * Builds the API with accounts, whose codes the test reads instead of email.
 * `options` changes Better Auth's settings, such as its limits, which are off
 * unless a test turns them on.
 */
export async function buildAppWithAccounts({
  database,
  graph,
  healthCheckTimeout,
  rateLimit,
  readers,
  ...options
}: Partial<Omit<AuthOptions, 'database' | 'sendCode'>> &
  Pick<AppOptions, 'rateLimit'> & {
    readonly database: Kysely<Database>;
    readonly graph: Driver;
    readonly healthCheckTimeout?: number;
    readonly readers?: ReaderOptions;
  }): Promise<AppWithAccounts> {
  const codes: CodeMessage[] = [];
  const auth = createAuth({
    baseUrl: 'http://localhost:3000',
    database,
    invitations: invitationStore(database),
    limits: false,
    origins: [webOrigin],
    secret: randomBytes(secretBytes).toString('base64'),
    sendCode: (message) => {
      codes.push(message);
    },
    signups: 'invitation',
    webOrigin,
    ...options,
  });
  const app = await buildApp({
    auth,
    corsOrigins: [webOrigin],
    database,
    graph,
    ...(healthCheckTimeout !== undefined && { healthCheckTimeout }),
    ...(rateLimit !== undefined && { rateLimit }),
    ...(readers !== undefined && { readers }),
    version: '0.0.0',
  });
  const signIn: AppWithAccounts['signIn'] = async ({
    email = `${randomUUID()}@dubbddb.test`,
    role = 'contributor',
  } = {}) => {
    const { token } = await createInvitation(database, {
      lifetime: invitationLifetime,
      role,
    });
    const held = await app.inject({
      body: { token },
      headers: { origin: webOrigin },
      method: 'PUT',
      url: '/v1/invitation',
    });
    const invitation = cookieFrom(
      held.headers['set-cookie'],
      auth.invitationCookieName,
    );
    const headers = { cookie: invitation ?? '', origin: webOrigin };
    await app.inject({
      body: { email, type: 'sign-in' },
      headers,
      method: 'POST',
      url: '/auth/email-otp/send-verification-otp',
    });
    const code = codes.findLast((message) => message.email === email)?.code;
    const signedIn = await app.inject({
      body: { email, otp: code ?? '' },
      headers,
      method: 'POST',
      url: '/auth/sign-in/email-otp',
    });
    const cookie = cookieFrom(signedIn.headers['set-cookie'], auth.cookieName);
    if (cookie === undefined) {
      throw new Error(`Signing in failed: ${signedIn.body}`);
    }
    // From the database rather than a signed-in request, which, through
    // `inject`, would name the account on the process's Sentry scope instead
    // of the request's own.
    const { id } = await database
      .selectFrom('user')
      .select('id')
      .where('email', '=', email)
      .executeTakeFirstOrThrow();
    return { accountId: id, cookie };
  };
  const sessionStart = `${auth.cookieName}=`;
  return {
    app,
    auth,
    codes,
    headersFor: (cookie) => ({
      cookie,
      origin: webOrigin,
      ...(cookie.startsWith(sessionStart) && {
        [csrfTokenHeader]: auth.csrfToken(cookie.slice(sessionStart.length)),
      }),
    }),
    signIn,
    [Symbol.asyncDispose]: async () => {
      await app.close();
    },
  };
}

/**
 * The value of the cookie named `name` among a response's `Set-Cookie` headers,
 * as `name=value`, ready for a `Cookie` header.
 */
export function cookieFrom(
  header: number | readonly string[] | string | undefined,
  name: string,
): string | undefined {
  const cookies = [header ?? []].flat().map(String);
  const cookie = cookies.find((each) => each.startsWith(`${name}=`));
  return cookie?.split(';', 1)[0];
}
