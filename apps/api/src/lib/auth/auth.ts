import type { Database, Kysely } from '@dubbddb/db';
import type { BetterAuthOptions } from 'better-auth';
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { getSchema } from 'better-auth/db';
import { admin, emailOTP } from 'better-auth/plugins';
import { createHmac } from 'node:crypto';
import { format } from 'node:util';
import { z } from 'zod';

import type { Role } from './access.ts';
import { accessControl, roleOf, rolePermissions } from './access.ts';
import { canSendCode, requestWindow } from './limits.ts';

/** How long a session lasts without use, in seconds: 30 days (ADR 0016). */
const sessionLifetime = 2_592_000;

/**
 * How often a session's end moves forward while it's used, in seconds: once a
 * day.
 */
const sessionRenewal = 86_400;

/**
 * Sign-in codes: 8 digits, valid for 10 minutes, and spent by three wrong tries
 * (ADR 0016).
 */
const codeLength = 8;
const codeLifetime = 600;
const codeTries = 3;

/**
 * How long a browser keeps an invitation it was given while its holder signs
 * in, in seconds: an hour. The link works again after that, until it's used.
 */
const invitationCookieLifetime = 3_600;

/**
 * The limits on Better Auth's routes, per reader's address, each over a minute:
 * 3 sign-ins and 3 requests for a code, and 100 of anything else, against the
 * 300 reads that the rest of the API allows (ADR 0016).
 */
const signInLimit = { max: 3, window: requestWindow };
const authLimit = { max: 100, window: requestWindow };

/** What a sign-in to a suspended account is told. */
const suspendedMessage = 'This account is suspended.';

/** Better Auth, behind the API's own interface (ADR 0018). */
export interface Auth {
  /**
   * The API's origin, as browsers reach it, which Better Auth reads its paths
   * from.
   */
  readonly baseUrl: string;
  /** The session cookie's name, which a `401`'s challenge names (ADR 0016). */
  readonly cookieName: string;
  /**
   * The CSRF token of the session whose cookie holds `sessionCookie`, as a
   * browser sends it. It's a keyed hash, so nothing stores it, and it gives
   * nothing of the cookie away (ADR 0028).
   */
  readonly csrfToken: (sessionCookie: string) => string;
  /** Answers a request to one of Better Auth's routes, under `/auth`. */
  readonly handle: (request: Request) => Promise<Response>;
  /**
   * The `Set-Cookie` that lets this browser bring the invitation `token` to its
   * first sign-in, whatever the method.
   */
  readonly invitationCookie: (token: string) => string;
  /** The invitation cookie's name, which a browser holding one sends. */
  readonly invitationCookieName: string;
  /**
   * The account signed in on a request with `headers`, if any. It doesn't move
   * the session's end, which Better Auth's own routes do. A suspended account's
   * session counts as none.
   */
  readonly signedIn: (headers: Headers) => Promise<SignedIn | undefined>;
}

/**
 * The header in which the API's route for Better Auth tells it each client's
 * address, as the API's own rate limit finds it, for the limits on signing in.
 * The route sets it on every request, over any value a client sent.
 */
export const addressHeader = 'dubbddb-client-address';

/** What `createAuth` needs. */
export interface AuthOptions {
  /**
   * The API's origin, as browsers reach it, such as `https://api.dubbddb.com`.
   * Over HTTPS, every cookie is `Secure`, and the session's takes `__Host-`.
   */
  readonly baseUrl: string;
  readonly database: Kysely<Database>;
  readonly invitations: Invitations;
  readonly limits?: boolean;
  /**
   * Whether Better Auth's limits apply. They do unless a test turns them off.
   */
  /**
   * Where Better Auth's warnings and errors go, such as the API's own logger.
   * Without it, they go nowhere, as in the tests.
   */
  readonly log?: (
    level: 'debug' | 'error' | 'info' | 'warn',
    message: string,
  ) => void;
  /** The web app's origins, whose pages may call Better Auth's routes. */
  readonly origins: readonly string[];
  readonly providers?: {
    readonly discord?: ProviderKeys | undefined;
    readonly github?: ProviderKeys | undefined;
  };
  /**
   * The secret that signs the session cookie, and that the keys for CSRF
   * tokens and for the hashes of codes and addresses come from: at least 32
   * random bytes.
   */
  readonly secret: string;
  /**
   * Sends a code by email. It's called without waiting for it, so the time an
   * answer takes says nothing about the address; it reports its own failures.
   */
  readonly sendCode: (message: CodeMessage) => void;
  /**
   * `invitation` during the beta: a first sign-in needs an invitation. `open`
   * from the release candidate (ADR 0016).
   */
  readonly signups: 'invitation' | 'open';
  /**
   * The web app's origin, where a provider sends people back: to a page that
   * changes nothing, and posts what the provider sent to the API (ADR 0025).
   */
  readonly webOrigin: string;
}

/**
 * A sign-in code to email. `change-email` codes go to an address that a
 * signed-in account is moving to.
 */
export interface CodeMessage {
  readonly code: string;
  readonly email: string;
  readonly purpose: 'change-email' | 'sign-in';
}

/** What the API holds about an invitation while someone signs in with it. */
export interface Invitations {
  /**
   * Spends the invitation whose token is `token` on a new account, and returns
   * the role the account takes, or `undefined` when the invitation can't be
   * used.
   */
  readonly claim: (token: string) => Promise<Role | undefined>;
  /** Whether `token` names an invitation that can still be used. */
  readonly isValid: (token: string) => Promise<boolean>;
  /**
   * Records that the invitation whose token is `token` made the account
   * `accountId`.
   */
  readonly recordUse: (token: string, accountId: string) => Promise<void>;
}

/** The account signed in on a request. */
export interface SignedIn {
  readonly accountId: string;
  readonly role: Role;
  readonly sessionId: string;
}

/** The keys of a provider's OAuth app. */
interface ProviderKeys {
  readonly clientId: string;
  readonly clientSecret: string;
}

/**
 * Better Auth for dubbddb: GitHub, Discord, and codes by email; sessions in
 * Postgres; roles from its admin plugin, whose routes the API never serves.
 */
export function createAuth(options: AuthOptions): Auth {
  const { config, cookieName, invitationCookieName, isSecure } =
    settingsFor(options);
  const auth = betterAuth(config);
  const csrfKey = keyFor('CSRF tokens', options.secret);

  return {
    baseUrl: options.baseUrl,
    cookieName,
    csrfToken: (sessionCookie) => keyedHash(csrfKey, sessionCookie),
    handle: async (request) => await auth.handler(request),
    invitationCookie: (token) =>
      [
        `${invitationCookieName}=${token}`,
        'Path=/',
        'HttpOnly',
        'SameSite=Lax',
        `Max-Age=${String(invitationCookieLifetime)}`,
        ...(isSecure ? ['Secure'] : []),
      ].join('; '),
    invitationCookieName,
    signedIn: async (headers) => {
      const signedIn = await auth.api.getSession({
        headers,
        query: { disableRefresh: true },
      });
      if (signedIn === null || (signedIn.user.banned ?? false)) {
        return undefined;
      }
      const { session, user } = signedIn;
      return {
        accountId: user.id,
        role: roleOf(user.role),
        sessionId: session.id,
      };
    },
  };
}

/**
 * The tables and columns that Better Auth, with these settings, expects to
 * find, for the test that compares them with the migrations.
 */
export function expectedSchema(
  options: AuthOptions,
): ReturnType<typeof getSchema> {
  return getSchema(settingsFor(options).config);
}

/**
 * The address and purpose of a request for a code, as its body names them, or
 * neither when the body isn't what Better Auth takes. Better Auth checks the
 * body itself; this reads only what the hook needs.
 */
const codeRequestSchema = z
  .object({
    email: z.string().toLowerCase().optional(),
    type: z.string().optional(),
  })
  .catch({});

/**
 * The web app's page that a provider sends people back to, which posts what
 * the provider sent to the API's `POST /auth/callback/:provider` (ADR 0025).
 */
function callbackPage(
  webOrigin: string,
  provider: 'discord' | 'github',
): string {
  return new URL(`/sign-in/callback/${provider}`, webOrigin).href;
}

/**
 * A keyed SHA-256, in base64url: what a code or an address is stored as, so the
 * rows alone can't reverse it, and what a session's CSRF token is.
 */
function keyedHash(key: Buffer, value: string): string {
  return createHmac('sha256', key).update(value).digest('base64url');
}

/**
 * The key for one purpose alone, made from `secret`. Better Auth signs its
 * cookies by the same hash, with the secret itself as the key, so a hash that
 * the API gave out under that key would sign a cookie.
 */
function keyFor(purpose: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(`dubbddb: ${purpose}`).digest();
}

/**
 * Refuses the sign-in that has just made `session` if its account is suspended,
 * and ends the session. Better Auth checks for a suspension before it writes
 * the session, so one that commits between the two ends the account's other
 * sessions and misses this one. Reading the account with a lock waits for a
 * suspension that hasn't committed yet.
 */
async function refuseIfSuspended(
  database: Kysely<Database>,
  session: { readonly id: string; readonly userId: string },
): Promise<void> {
  const { banned } = await database
    .selectFrom('user')
    .select('banned')
    .where('id', '=', session.userId)
    .forShare()
    .executeTakeFirstOrThrow();
  if (!banned) {
    return;
  }
  await database.deleteFrom('session').where('id', '=', session.id).execute();
  // As the admin plugin refuses an account that was suspended before.
  throw new APIError('FORBIDDEN', {
    code: 'BANNED_USER',
    message: suspendedMessage,
  });
}

/** Better Auth's settings for `options`, with the cookie names they set. */
function settingsFor(options: AuthOptions) {
  const isSecure = new URL(options.baseUrl).protocol === 'https:';
  const prefix = isSecure ? '__Host-' : '';
  const cookieName = `${prefix}dubbddb.session`;
  const invitationCookieName = `${prefix}dubbddb.invitation`;
  const hashKey = keyFor('codes and addresses', options.secret);
  const { discord, github } = options.providers ?? {};

  /** The invitation that the request in `context` brings, if any. */
  const invitationOf = (
    context: undefined | { readonly getCookie: (name: string) => unknown },
  ): string | undefined => {
    const token = context?.getCookie(invitationCookieName);
    return typeof token === 'string' ? token : undefined;
  };

  const config = {
    account: {
      // Accounts join only from the account page, never because two
      // providers share an address (ADR 0016).
      accountLinking: { disableImplicitLinking: true, enabled: true },
      updateAccountOnSignIn: false,
    },
    advanced: {
      cookiePrefix: 'dubbddb',
      cookies: { session_token: { name: cookieName } },
      database: { generateId: 'uuid' },
      // Better Auth prefixes every Secure cookie's name with `__Secure-`, so
      // the session's takes `__Host-` only with its own prefixing off and the
      // attribute set here.
      defaultCookieAttributes: {
        httpOnly: true,
        path: '/',
        sameSite: 'lax',
        secure: isSecure,
      },
      disableOriginCheck: false,
      ipAddress: { ipAddressHeaders: [addressHeader] },
      useSecureCookies: false,
    },
    appName: 'dubbddb',
    basePath: '/auth',
    baseURL: options.baseUrl,
    database: { db: options.database, transaction: true, type: 'postgres' },
    // Better Auth writes a provider's tokens, and a person's name and picture,
    // only when it makes an account, since it updates none of them on later
    // sign-ins (`updateAccountOnSignIn` is off) and its routes that would are
    // closed. The migration refuses them all, so a path missed here fails
    // loudly.
    databaseHooks: {
      account: {
        create: {
          // eslint-disable-next-line @typescript-eslint/require-await -- Better Auth's database hooks return a promise, and this one has nothing to wait for.
          before: async (account) => ({ data: withoutTokens(account) }),
        },
      },
      session: {
        create: {
          after: async (session) => {
            await refuseIfSuspended(options.database, session);
          },
        },
      },
      user: {
        create: {
          after: async (user, context) => {
            const token = invitationOf(context ?? undefined);
            if (token !== undefined) {
              await options.invitations.recordUse(token, user.id);
            }
          },
          before: async (user, context) => {
            const token = invitationOf(context ?? undefined);
            const role =
              token === undefined
                ? undefined
                : await options.invitations.claim(token);
            if (role === undefined && options.signups === 'invitation') {
              throw new APIError('FORBIDDEN', {
                code: 'invitation_required',
                message: 'dubbddb is open by invitation during its beta.',
              });
            }
            return {
              data: {
                ...user,
                image: undefined,
                name: '',
                role: role ?? 'contributor',
              },
            };
          },
        },
      },
    },
    emailAndPassword: { enabled: false },
    hooks: {
      before: createAuthMiddleware(async (context) => {
        if (context.path !== '/email-otp/send-verification-otp') {
          return undefined;
        }
        const { email, type } = codeRequestSchema.parse(context.body);
        if (email === undefined) {
          return undefined;
        }
        // Codes go only to an account's address, or to whoever brings an
        // invitation, and everyone else gets the same answer (ADR 0024).
        const isKnown =
          (await context.context.internalAdapter.findUserByEmail(email)) !==
          null;
        const token = invitationOf(context);
        const isInvited =
          options.signups === 'open' ||
          (token !== undefined && (await options.invitations.isValid(token)));
        if (type !== 'sign-in' || !(isKnown || isInvited)) {
          return await context.json({ success: true });
        }
        const isWithinLimit = await canSendCode(
          options.database,
          keyedHash(hashKey, email),
        );
        if (!isWithinLimit) {
          throw new APIError('TOO_MANY_REQUESTS', {
            message: 'Too many codes for this address. Try again later.',
          });
        }
        return undefined;
      }),
    },
    logger:
      options.log === undefined
        ? { disabled: true }
        : {
            log: (level, message, ...details: readonly unknown[]) => {
              options.log?.(level, format(message, ...details));
            },
          },
    plugins: [
      admin({
        ac: accessControl,
        adminRoles: ['admin'],
        bannedUserMessage: suspendedMessage,
        defaultRole: 'contributor',
        roles: rolePermissions,
      }),
      emailOTP({
        allowedAttempts: codeTries,
        changeEmail: { enabled: true },
        expiresIn: codeLifetime,
        otpLength: codeLength,
        // eslint-disable-next-line @typescript-eslint/require-await -- Better Auth takes a function that returns a promise, and the code is sent without waiting.
        sendVerificationOTP: async ({ email, otp, type }) => {
          options.sendCode({
            code: otp,
            email,
            purpose: type === 'change-email' ? 'change-email' : 'sign-in',
          });
        },
        // eslint-disable-next-line @typescript-eslint/require-await -- Better Auth takes a function that returns a promise, and an HMAC has nothing to wait for.
        storeOTP: { hash: async (code) => keyedHash(hashKey, code) },
      }),
    ],
    rateLimit: {
      customRules: {
        '/email-otp/send-verification-otp': signInLimit,
        '/sign-in/*': signInLimit,
      },
      enabled: options.limits ?? true,
      max: authLimit.max,
      modelName: 'rateLimit',
      storage: 'database',
      window: authLimit.window,
    },
    secret: options.secret,
    session: {
      cookieCache: { enabled: false },
      expiresIn: sessionLifetime,
      updateAge: sessionRenewal,
    },
    socialProviders: {
      ...(discord !== undefined && {
        discord: {
          ...discord,
          mapProfileToUser: withoutProfile,
          redirectURI: callbackPage(options.webOrigin, 'discord'),
        },
      }),
      ...(github !== undefined && {
        github: {
          ...github,
          disableDefaultScope: true,
          mapProfileToUser: withoutProfile,
          redirectURI: callbackPage(options.webOrigin, 'github'),
          scope: ['user:email'],
        },
      }),
    },
    trustedOrigins: [...options.origins],
    user: {
      additionalFields: {
        license: { input: false, required: false, type: 'string' },
        licenseAgreedAt: { input: false, required: false, type: 'date' },
        publicName: { input: false, required: false, type: 'string' },
      },
      validateUserInfo: async ({ source, user }, context) => {
        if (source.method === 'oauth' && !(user.emailVerified ?? false)) {
          return {
            error: 'email_not_verified',
            errorDescription:
              'Your account there has no verified email address.',
          };
        }
        if (source.action !== 'create-user' || options.signups === 'open') {
          return undefined;
        }
        const token = invitationOf(context);
        const isInvited =
          token !== undefined && (await options.invitations.isValid(token));
        return isInvited
          ? undefined
          : {
              error: 'invitation_required',
              errorDescription:
                'dubbddb is open by invitation during its beta.',
            };
      },
    },
    verification: { storeIdentifier: 'hashed' },
  } satisfies BetterAuthOptions;
  return { config, cookieName, invitationCookieName, isSecure };
}

/**
 * What a provider's profile adds to an account: neither the person's name nor
 * their picture, which dubbddb never keeps. An account shows its public name.
 */
function withoutProfile(): { readonly image: undefined; readonly name: '' } {
  return { image: undefined, name: '' };
}

/**
 * The parts of an account's sign-in with a provider that Better Auth would
 * keep, less the provider's tokens, which dubbddb never keeps (ADR 0016).
 */
function withoutTokens<Account extends object>(account: Account): Account {
  return {
    ...account,
    accessToken: undefined,
    accessTokenExpiresAt: undefined,
    idToken: undefined,
    refreshToken: undefined,
    refreshTokenExpiresAt: undefined,
  };
}
