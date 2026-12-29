import type { FastifyReply, FastifyRequest, HTTPMethods } from 'fastify';

import type { App } from './app.ts';
import type { Permission } from './lib/auth/access.ts';
import { hasPermission } from './lib/auth/access.ts';
import type { Auth, SignedIn } from './lib/auth/auth.ts';
import { nameAccountOnReports } from './lib/monitoring/monitoring.ts';
import { sendProblem } from './problems.ts';

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * Who may use the route: anyone, any signed-in account, or an account with
     * a permission (ADR 0016). Every route declares one, which is checked as
     * the route is added.
     */
    readonly access?: Access;
  }

  interface FastifyInstance {
    /**
     * The access each route declares, by its method and path pattern, for the
     * test that walks it.
     */
    accessTable: () => readonly RouteAccess[];
  }
}

/** Who may use a route. Public routes never read the session (ADR 0005). */
type Access = 'public' | 'signed-in' | { readonly permission: Permission };

/** A route, by its method and path pattern, and the access it declares. */
interface RouteAccess {
  readonly access: Access;
  readonly method: HTTPMethods;
  readonly url: string;
}

/**
 * The methods that change nothing, which the origin check lets through, and the
 * CSRF token's too.
 */
const safeMethods: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

/** The account signed in on each request to a route that needs one. */
const signedInAccounts = new WeakMap<FastifyRequest, SignedIn>();

/**
 * The account behind a request to a route that needs one. Throws on a public
 * route, which never reads the session.
 */
export function accountOf(request: FastifyRequest): SignedIn {
  const account = signedInAccounts.get(request);
  if (account === undefined) {
    throw new Error(`${request.method} ${request.url} reads no session.`);
  }
  return account;
}

/**
 * Holds every route added after it to the access it declares. A route without
 * one is refused as it's added, and so is one that needs an account in an app
 * without accounts. A request to a route that needs an account and brings no
 * session gets `401 unauthenticated`, with the `Cookie` challenge that names
 * the session cookie; one whose account lacks the permission gets `403
 * forbidden` (ADR 0016).
 */
export function applyAccess(app: App, auth: Auth | undefined): void {
  const table: RouteAccess[] = [];
  app.addHook('onRoute', (route) => {
    const access = route.config?.access;
    const methods = [route.method].flat();
    const name = `${methods.join(', ')} ${route.url}`;
    if (access === undefined) {
      throw new Error(`${name} needs an access in its config (ADR 0016).`);
    }
    if (auth === undefined && requiresSession(access)) {
      throw new Error(`${name} needs accounts, and this app has none.`);
    }
    table.push(
      ...methods.map((method) => ({ access, method, url: route.url })),
    );
  });
  app.decorate('accessTable', () => [...table]);
  if (auth !== undefined) {
    // Before Fastify reads the body, so a request that may not use a route
    // learns that first, whatever it sent.
    app.addHook('onRequest', async (request, reply) => {
      await checkAccess(auth, request, reply);
    });
  }
}

/**
 * Refuses a request with an unsafe method from another site, as Go's
 * `http.CrossOriginProtection` does (ADR 0016). A request whose `Origin` is one
 * of `origins` passes; one with any other `Origin`, or with none and a
 * `Sec-Fetch-Site` of `same-site` or `cross-site`, gets `403 forbidden`. A
 * request with neither comes from no browser, and passes.
 */
export function applyOriginCheck(app: App, origins: readonly string[]): void {
  const allowed: ReadonlySet<string> = new Set(origins);
  app.addHook('onRequest', async (request, reply) => {
    if (!isWrite(request.method)) {
      return undefined;
    }
    const { origin } = request.headers;
    const site = request.headers['sec-fetch-site'];
    const isRefused =
      origin === undefined
        ? site === 'same-site' || site === 'cross-site'
        : !allowed.has(origin);
    return isRefused
      ? await sendProblem(
          reply,
          'forbidden',
          'A page from another site can’t change anything here.',
        )
      : undefined;
  });
}

/**
 * The challenge every `401` carries, as RFC 9110 requires: the `Cookie` scheme,
 * which names the session cookie that signing in sets (ADR 0016).
 */
export function cookieChallenge(auth: Pick<Auth, 'cookieName'>): string {
  return `Cookie realm="dubbddb", cookie-name="${auth.cookieName}"`;
}

/**
 * The value of the cookie that `request` brings under `name`, as the browser
 * sent it, or `undefined` without one. It's found as Better Auth finds it, as
 * the first whose name, trimmed, is `name`, so a check of this misses no
 * session that Better Auth reads.
 */
export function cookieOf(
  request: FastifyRequest,
  name: string,
): string | undefined {
  const cookie = (request.headers.cookie ?? '')
    .split(';')
    .find((pair) => pair.slice(0, pair.indexOf('=')).trim() === name);
  return cookie?.slice(cookie.indexOf('=') + 1);
}

/** A Fastify request's headers, as the Fetch API's `Headers`. */
export function headersOf(request: FastifyRequest): Headers {
  const headers = new Headers();
  for (const [name, value = []] of Object.entries(request.headers)) {
    for (const each of [value].flat()) {
      headers.append(name, each);
    }
  }
  return headers;
}

/** Whether requests with `method`, in either case, may change something. */
export function isWrite(method: string): boolean {
  return !safeMethods.has(method.toUpperCase());
}

/** Whether a route that declares `access` needs a signed-in account. */
export function requiresSession(
  access: Access | undefined,
): access is Exclude<Access, 'public'> {
  return access !== undefined && access !== 'public';
}

/**
 * Answers a request that `auth` finds may not use its route, and records the
 * account of one that may.
 */
async function checkAccess(
  auth: Auth,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<FastifyReply | undefined> {
  const { access } = request.routeOptions.config;
  if (!requiresSession(access)) {
    return undefined;
  }
  const account = await auth.signedIn(headersOf(request));
  if (account === undefined) {
    reply.header('www-authenticate', cookieChallenge(auth));
    return await sendProblem(
      reply,
      'unauthenticated',
      'This route needs a signed-in account.',
    );
  }
  if (
    access !== 'signed-in' &&
    !hasPermission(account.role, access.permission)
  ) {
    return await sendProblem(
      reply,
      'forbidden',
      "The account's role doesn't allow this.",
    );
  }
  signedInAccounts.set(request, account);
  nameAccountOnReports(account.accountId);
  return undefined;
}
