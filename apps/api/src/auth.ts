import { HttpStatus } from '@dubbddb/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import { cookieChallenge, headersOf } from './access.ts';
import type { App, ZodReadonlyReplies } from './app.ts';
import { sendCsrfToken } from './csrf.ts';
import type { Auth } from './lib/auth/auth.ts';
import { addressHeader } from './lib/auth/auth.ts';
import type { ReaderOptions } from './readers.ts';
import { readerAddress } from './readers.ts';

/**
 * The route that says who is signed in, and gives a page the CSRF token of its
 * session (ADR 0028).
 */
const sessionPath = '/auth/get-session';

/**
 * The routes of Better Auth's that the API serves, under `/auth`, each on its
 * own method: the session, signing in and out, by provider or by code, linking
 * providers, and moving an account to a new address (ADR 0016, ADR 0024). The
 * providers' callbacks are the API's own, below. Any other path, such as those
 * of Better Auth's admin plugin and its password routes, matches no route and
 * answers 404.
 */
const servedRoutes = [
  { method: 'GET', url: sessionPath },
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
 * `/v1` and the OpenAPI document (ADR 0016), so their schemas take any query
 * and any body, for Better Auth to check.
 */
export async function authRoutes(
  app: App,
  auth: Auth,
  readers: ReaderOptions,
): Promise<void> {
  await callbackRoutes(app, auth, readers);
  for (const { method, url } of servedRoutes) {
    app.route({
      config: { access: 'public', cacheControl: 'no-store' },
      handler: async (request, reply) => {
        if (url === sessionPath) {
          sendCsrfToken(reply, auth);
        }
        return await sendResponse(reply, auth, {
          response: await auth.handle(
            webRequestOf(request, auth.baseUrl, readers),
          ),
        });
      },
      method,
      schema: {
        hide: true,
        querystring: z.looseObject({}),
        ...(method === 'POST' && { body: z.unknown() }),
      },
      url,
    });
  }
}

/** The providers whose sign-ins the web app's page posts back to the API. */
const providers = ['discord', 'github'] as const;

/** The type of a form that a page posts without a script. */
const formMediaType = 'application/x-www-form-urlencoded';

/**
 * Better Auth's own callback request for what the web app's page posted: a
 * GET, made in-process, whose query holds the form's fields, as the provider's
 * redirect would have.
 */
function callbackRequestOf(
  request: FastifyRequest,
  form: Readonly<Record<string, string>>,
  {
    baseUrl,
    provider,
    readers,
  }: {
    readonly baseUrl: string;
    readonly provider: (typeof providers)[number];
    readonly readers: ReaderOptions;
  },
): Request {
  const headers = headersOf(request);
  headers.delete('content-length');
  headers.delete('content-type');
  headers.set(addressHeader, readerAddress(request, readers));
  const url = new URL(`/auth/callback/${provider}`, baseUrl);
  url.search = new URLSearchParams(form).toString();
  return new Request(url, { headers, method: 'GET' });
}

/**
 * Adds `POST /auth/callback/:provider` for each provider. The provider sends
 * the browser back to a page of the web app, which changes nothing and posts
 * here, as a form, what the provider sent, so that signing in happens on POST
 * rather than on the GET of the provider's redirect (RFC 9110, 9.2.1; ADR
 * 0025). Better Auth finishes it as its own callback does, in-process, and its
 * redirect to the page that shows how it went comes back as 303 See Other,
 * which the browser follows with a GET. Only these routes take a form. A form
 * can't send the CSRF token, so OAuth's `state` protects them instead (ADR
 * 0028).
 */
async function callbackRoutes(
  app: App,
  auth: Auth,
  readers: ReaderOptions,
): Promise<void> {
  await app.register((plugin, _options, done) => {
    const scope = plugin.withTypeProvider<ZodReadonlyReplies>();
    scope.addContentTypeParser(
      formMediaType,
      { parseAs: 'string' },
      // eslint-disable-next-line @typescript-eslint/require-await -- Fastify takes a parser that returns a promise, rather than a callback whose `done` takes null, and parsing a form has nothing to wait for.
      async (_request: FastifyRequest, body: string) =>
        Object.fromEntries(new URLSearchParams(body)),
    );
    for (const provider of providers) {
      scope.post(
        `/auth/callback/${provider}`,
        {
          config: { access: 'public', csrfToken: false },
          schema: { body: z.record(z.string(), z.string()), hide: true },
        },
        async (request, reply) => {
          const answer = await auth.handle(
            callbackRequestOf(request, request.body, {
              baseUrl: auth.baseUrl,
              provider,
              readers,
            }),
          );
          return await sendResponse(reply, auth, {
            response: answer,
            status:
              answer.status === HttpStatus.FOUND
                ? HttpStatus.SEE_OTHER
                : answer.status,
          });
        },
      );
    }
    done();
  });
}

/**
 * Sends Better Auth's `response` through Fastify: its status, its headers, each
 * cookie in a `Set-Cookie` of its own, and its body. Nothing under `/auth` may
 * be stored (ADR 0016). `status`, when given, replaces the response's. Where
 * Better Auth leaves out what RFC 9110 has a `401`
 * carry, the session cookie's challenge goes with it, and its count of seconds
 * before a refused request may be tried again goes in `Retry-After` as well.
 */
async function sendResponse(
  reply: FastifyReply,
  auth: Auth,
  {
    response,
    status = response.status,
  }: { readonly response: Response; readonly status?: number },
): Promise<FastifyReply> {
  reply.code(status);
  for (const [name, value] of response.headers) {
    if (name !== 'set-cookie') {
      reply.header(name, value);
    }
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length > 0) {
    reply.header('set-cookie', cookies);
  }
  if (response.status === HttpStatus.UNAUTHORIZED) {
    reply.header('www-authenticate', cookieChallenge(auth));
  }
  const retryAfter = response.headers.get('x-retry-after');
  if (retryAfter !== null) {
    reply.header('retry-after', retryAfter);
  }
  reply.header('cache-control', 'no-store');
  return await reply.send(await response.text());
}

/**
 * The Fetch API's request for a Fastify one, at the API's own origin, which
 * Better Auth reads its paths from. Fastify has parsed a body already, and only
 * JSON reaches here, so a body goes on as JSON at its new length. A request
 * without one, such as signing out, goes on without one: the route's schema has
 * turned its missing body into `null`. The client's address goes with it, as
 * the API's rate limit finds it, so the limits on signing in count the reader a
 * page is rendered for, not the web server.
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
      request.body !== null && { body: JSON.stringify(request.body) }),
  });
}
