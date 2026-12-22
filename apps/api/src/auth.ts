import { HttpStatus } from '@dubbddb/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';

import { cookieChallenge, headersOf } from './access.ts';
import type { App } from './app.ts';
import type { Auth } from './lib/auth/auth.ts';
import { addressHeader } from './lib/auth/auth.ts';
import type { ReaderOptions } from './readers.ts';
import { readerAddress } from './readers.ts';

/**
 * The routes of Better Auth's that the API serves, under `/auth`, each on its
 * own method: the session, signing in and out, by provider or by code, linking
 * providers, and moving an account to a new address (ADR 0016, ADR 0024). Any
 * other path, such as those of Better Auth's admin plugin and its password
 * routes, matches no route and answers 404.
 */
const servedRoutes = [
  { method: 'GET', url: '/auth/callback/discord' },
  { method: 'GET', url: '/auth/callback/github' },
  { method: 'GET', url: '/auth/get-session' },
  { method: 'GET', url: '/auth/list-accounts' },
  { method: 'POST', url: '/auth/email-otp/change-email' },
  { method: 'POST', url: '/auth/email-otp/request-email-change' },
  { method: 'POST', url: '/auth/email-otp/send-verification-otp' },
  { method: 'POST', url: '/auth/link-social' },
  { method: 'POST', url: '/auth/sign-in/email-otp' },
  { method: 'POST', url: '/auth/sign-in/social' },
  { method: 'POST', url: '/auth/sign-out' },
  { method: 'POST', url: '/auth/unlink-account' },
] as const;

/**
 * Adds each of `servedRoutes`, which hand their requests to Better Auth. As
 * routes of the API's own, they answer other methods with 405 and `Allow`, and
 * `HEAD` as `GET`. They keep Better Auth's own requests and responses, outside
 * `/v1` and the OpenAPI document (ADR 0016).
 */
export function authRoutes(app: App, auth: Auth, readers: ReaderOptions): void {
  for (const { method, url } of servedRoutes) {
    app.route({
      config: { access: 'public', cacheControl: 'no-store' },
      handler: async (request, reply) =>
        sendResponse(
          reply,
          auth,
          await auth.handle(webRequestOf(request, auth.baseUrl, readers)),
        ),
      method,
      schema: { hide: true },
      url,
    });
  }
}

/**
 * Sends Better Auth's `response` through Fastify: its status, its headers, each
 * cookie in a `Set-Cookie` of its own, and its body. Nothing under `/auth` may
 * be stored (ADR 0016). Where Better Auth leaves out what RFC 9110 has a `401`
 * carry, the session cookie's challenge goes with it, and its count of seconds
 * before a refused request may be tried again goes in `Retry-After` as well.
 */
async function sendResponse(
  reply: FastifyReply,
  auth: Auth,
  response: Response,
): Promise<FastifyReply> {
  void reply.code(response.status);
  for (const [name, value] of response.headers) {
    if (name !== 'set-cookie') {
      void reply.header(name, value);
    }
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) {
    void reply.header('set-cookie', cookies);
  }
  if (response.status === HttpStatus.UNAUTHORIZED) {
    void reply.header('www-authenticate', cookieChallenge(auth));
  }
  const retryAfter = response.headers.get('x-retry-after');
  if (retryAfter !== null) {
    void reply.header('retry-after', retryAfter);
  }
  void reply.header('cache-control', 'no-store');
  return reply.send(await response.text());
}

/**
 * The Fetch API's request for a Fastify one, at the API's own origin, which
 * Better Auth reads its paths from. Fastify has parsed a body already, and only
 * JSON reaches here, so a body goes on as JSON at its new length, and a request
 * without one, such as signing out, goes on without one. The client's address
 * goes with it, as the API's rate limit finds it, so the limits on signing in
 * count the reader a page is rendered for, not the web server.
 */
function webRequestOf(
  request: FastifyRequest,
  baseUrl: string,
  readers: ReaderOptions,
): Request {
  const headers = headersOf(request);
  headers.delete('content-length');
  headers.set(addressHeader, readerAddress(request, readers));
  return new Request(new URL(request.url, baseUrl), {
    headers,
    // A HEAD is a GET whose content Fastify leaves out (RFC 9110, 9.3.2).
    method: request.method === 'HEAD' ? 'GET' : request.method,
    ...(request.method === 'POST' &&
      request.body !== undefined && { body: JSON.stringify(request.body) }),
  });
}
