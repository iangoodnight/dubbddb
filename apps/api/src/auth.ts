import type { FastifyReply, FastifyRequest } from 'fastify';

import { headersOf } from './access.ts';
import type { App } from './app.ts';
import type { Auth } from './lib/auth/auth.ts';
import { addressHeader } from './lib/auth/auth.ts';
import { sendProblem } from './problems.ts';
import type { ReaderOptions } from './readers.ts';
import { readerAddress } from './readers.ts';

/**
 * The routes of Better Auth's that the API serves, under `/auth`: the session,
 * signing in and out, by provider or by code, linking providers, and moving an
 * account to a new address (ADR 0016, ADR 0024). Every other route of Better
 * Auth's, such as its admin plugin's and its password routes, answers 404.
 */
const servedRoutes: ReadonlySet<string> = new Set([
  'GET /auth/callback/discord',
  'GET /auth/callback/github',
  'GET /auth/get-session',
  'GET /auth/list-accounts',
  'POST /auth/email-otp/change-email',
  'POST /auth/email-otp/request-email-change',
  'POST /auth/email-otp/send-verification-otp',
  'POST /auth/link-social',
  'POST /auth/sign-in/email-otp',
  'POST /auth/sign-in/social',
  'POST /auth/sign-out',
  'POST /auth/unlink-account',
]);

/**
 * Adds `/auth/*`, which hands each of `servedRoutes` to Better Auth. Its routes
 * keep Better Auth's own requests and responses, outside `/v1` and the OpenAPI
 * document (ADR 0016).
 */
export function authRoutes(app: App, auth: Auth, readers: ReaderOptions): void {
  app.route({
    config: { access: 'public', cacheControl: 'no-store' },
    handler: async (request, reply) => {
      const path = pathOf(request.url);
      return servedRoutes.has(`${request.method} ${path}`)
        ? sendResponse(
            reply,
            await auth.handle(webRequestOf(request, auth.baseUrl, readers)),
          )
        : sendProblem(
            request,
            reply,
            'not_found',
            `No route matches ${request.method} ${path}.`,
          );
    },
    method: ['GET', 'POST'],
    schema: { hide: true },
    url: '/auth/*',
  });
}

/** The path of a request URL, without its query. */
function pathOf(url: string): string {
  const queryStart = url.indexOf('?');
  return queryStart === -1 ? url : url.slice(0, queryStart);
}

/**
 * Sends Better Auth's `response` through Fastify: its status, its headers, each
 * cookie in a `Set-Cookie` of its own, and its body. Nothing under `/auth` may
 * be stored (ADR 0016).
 */
async function sendResponse(
  reply: FastifyReply,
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
    method: request.method,
    ...(request.method === 'POST' &&
      request.body !== undefined && { body: JSON.stringify(request.body) }),
  });
}
