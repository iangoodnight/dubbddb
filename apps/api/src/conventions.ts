import { HttpStatus, isSuccessful } from '@dubbddb/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

import type { App } from './app.ts';
import { sendProblem } from './problems.ts';

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * The Cache-Control of the route's successful responses. Every GET route
     * sets one, as docs/conventions/http-api.md describes.
     */
    readonly cacheControl?: string;
  }

  interface FastifyInstance {
    /**
     * Each route's path pattern, with every method it answers, including HEAD
     * and OPTIONS.
     */
    routeTable: () => ReadonlyMap<string, readonly string[]>;
  }
}

/** The order methods are listed in, in Allow and in preflight answers. */
const methodOrder = [
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'OPTIONS',
] as const;

/**
 * The one patch format `PATCH` takes, JSON Merge Patch (RFC 7396), which
 * `Accept-Patch` advertises (RFC 5789).
 */
export const mergePatchMediaType = 'application/merge-patch+json';

/** The request headers a page from another origin may send. */
const allowedRequestHeaders = 'Content-Type, If-Match, If-None-Match';

/** How long a browser may reuse a preflight answer, in seconds. */
const preflightMaxAge = 600;

interface Route {
  readonly methods: ReadonlySet<string>;
  readonly pattern: URLPattern;
}

/**
 * Applies the conventions in docs/conventions/http-api.md that every route
 * shares, from the routes registered after it:
 *
 * - A path's other methods get 405, and OPTIONS gets 204, both with Allow. HEAD
 *   comes with every GET route from Fastify.
 * - Every successful GET or HEAD gets a strong ETag, hashed from the body, and
 *   a request whose If-None-Match matches it gets 304.
 * - A successful read gets its route's Cache-Control, and anything else gets
 *   `no-store`. A GET route without one is refused when it's added.
 * - OPTIONS on a path that takes PATCH, and a PATCH of another type, which
 *   gets 415, say in `Accept-Patch` that PATCH takes JSON Merge Patch.
 * - A PATCH body of another type than JSON Merge Patch gets 415, and so does a
 *   JSON Merge Patch sent with any other method.
 * - A PATCH body is a JSON Merge Patch for its route's object schema: one that
 *   isn't an object, names a member the schema doesn't have, or sets one to
 *   `null` that `null` doesn't clear, gets `422 invalid_patch`. A PATCH route
 *   without an object schema is refused when it's added.
 */
export function applyConventions(app: App): void {
  const routes = new Map<string, Route>();

  app.addHook('onRoute', (route) => {
    // HEAD comes with GET, and OPTIONS is answered below for every path.
    const methods = [route.method]
      .flat()
      .filter((method) => method !== 'HEAD' && method !== 'OPTIONS');
    if (methods.length === 0) {
      return;
    }
    if (methods.includes('GET') && route.config?.cacheControl === undefined) {
      throw new Error(
        `GET ${route.url} needs a cacheControl in its config (docs/conventions/http-api.md).`,
      );
    }
    if (
      methods.includes('PATCH') &&
      !(route.schema?.body instanceof z.ZodObject)
    ) {
      throw new Error(
        `PATCH ${route.url} needs an object schema for its body (docs/conventions/http-api.md).`,
      );
    }
    routes.set(
      route.url,
      withMethods(routes.get(route.url), route.url, methods),
    );
  });

  /**
   * Every method that some route answers for `path`, in `methodOrder`, or none
   * when no route matches it.
   */
  function allowedMethods(path: string): string[] {
    const methods = new Set<string>();
    for (const route of routes.values()) {
      if (route.pattern.test({ pathname: path })) {
        for (const method of route.methods) {
          methods.add(method);
        }
      }
    }
    return withImpliedMethods(methods);
  }

  app.decorate(
    'routeTable',
    () =>
      new Map(
        [...routes].map(([url, route]) => [
          url,
          withImpliedMethods(route.methods),
        ]),
      ),
  );

  // Requests that no route answers end here, including every OPTIONS
  // request: the CORS plugin's catch-all OPTIONS route passes them on.
  app.setNotFoundHandler((request, reply) => {
    const path = pathOf(request.url);
    const allowed = allowedMethods(path);
    if (allowed.length === 0) {
      return sendProblem(
        reply,
        'not_found',
        `No route matches ${request.method} ${path}.`,
      );
    }
    reply.header('allow', allowed.join(', '));
    return request.method === 'OPTIONS'
      ? answerOptions(request, reply, allowed)
      : sendProblem(
          reply,
          'method_not_allowed',
          `${path} answers ${allowed.join(', ')}, not ${request.method}.`,
        );
  });

  // Before the body's schema, which would answer a patch that can't apply with
  // `invalid_body`.
  app.addHook('preValidation', async (request, reply) => {
    // OPTIONS, and what no route matches, end in the handler above.
    if (!routes.has(request.routeOptions.url ?? '')) {
      return undefined;
    }
    const wrongType = mediaTypeRefusal(request);
    if (wrongType !== undefined) {
      return await sendProblem(reply, 'unsupported_media_type', wrongType);
    }
    const schema = request.routeOptions.schema?.body;
    if (request.method !== 'PATCH' || !(schema instanceof z.ZodObject)) {
      return undefined;
    }
    // A missing body is no patch, and the schema refuses it.
    const refusal =
      request.body === undefined
        ? undefined
        : patchRefusal(schema, request.body);
    return refusal === undefined
      ? undefined
      : await sendProblem(reply, 'invalid_patch', refusal);
  });

  app.addHook('onSend', async (request, reply, payload) => {
    if (!reply.hasHeader('cache-control')) {
      reply.header('cache-control', cacheControlOf(request, reply));
    }
    // A patch of another type learns the one the API takes (RFC 5789, 2.2).
    if (
      request.method === 'PATCH' &&
      reply.statusCode === HttpStatus.UNSUPPORTED_MEDIA_TYPE
    ) {
      reply.header('accept-patch', mergePatchMediaType);
    }
    if (
      isRead(request) &&
      reply.statusCode === HttpStatus.OK &&
      (typeof payload === 'string' || Buffer.isBuffer(payload))
    ) {
      await applyEntityTag(request, reply, payload);
    }
    return payload;
  });
}

/**
 * Answers OPTIONS for a path that some route answers. A browser's preflight
 * also learns which methods and request headers a cross-origin page may use,
 * when the CORS plugin has allowed the page's origin.
 */
function answerOptions(
  request: FastifyRequest,
  reply: FastifyReply,
  allowed: readonly string[],
): FastifyReply {
  const isPreflight =
    request.headers.origin !== undefined &&
    request.headers['access-control-request-method'] !== undefined;
  if (isPreflight && reply.hasHeader('access-control-allow-origin')) {
    reply
      .header('access-control-allow-methods', allowed.join(', '))
      .header('access-control-allow-headers', allowedRequestHeaders)
      .header('access-control-max-age', String(preflightMaxAge));
  }
  // A resource that takes PATCH says in what format (RFC 5789, 3.1).
  if (allowed.includes('PATCH')) {
    reply.header('accept-patch', mergePatchMediaType);
  }
  return reply.code(HttpStatus.NO_CONTENT).send();
}

/**
 * Gives a successful read a strong ETag, hashed from its body, and answers 304
 * instead when the request's If-None-Match names that tag.
 */
async function applyEntityTag(
  request: FastifyRequest,
  reply: FastifyReply,
  payload: Buffer | string,
): Promise<void> {
  const tag = await hashOf(payload);
  reply.header('etag', `"${tag}"`);
  if (isNotModified(request.headers['if-none-match'], tag)) {
    // A 304 keeps the 200's validators and caching headers. Node sends no body
    // with it, and the Content-Length Fastify sets is the 200's, as RFC 9110
    // allows.
    reply.code(HttpStatus.NOT_MODIFIED).removeHeader('content-type');
  }
}

/**
 * The Cache-Control of a response whose route set none: the route's own for a
 * successful read, and `no-store` for anything else.
 */
function cacheControlOf(request: FastifyRequest, reply: FastifyReply): string {
  const routePolicy =
    isRead(request) && isSuccessful(reply.statusCode)
      ? request.routeOptions.config.cacheControl
      : undefined;
  return routePolicy ?? 'no-store';
}

/**
 * The SHA-256 of a body, in base64url. WebCrypto hashes off the event loop, so
 * a large body doesn't hold up other requests.
 */
async function hashOf(payload: Buffer | string): Promise<string> {
  const bytes =
    typeof payload === 'string'
      ? new TextEncoder().encode(payload)
      : new Uint8Array(payload);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Buffer.from(digest).toString('base64url');
}

/**
 * Whether an If-None-Match header names the opaque tag `tag`, so the client's
 * copy is current. RFC 9110 compares weakly here, so `W/"x"` matches `"x"`, and
 * `*` matches any current representation.
 */
function isNotModified(header: string | undefined, tag: string): boolean {
  if (header === undefined) {
    return false;
  }
  if (header.trim() === '*') {
    return true;
  }
  for (const { groups } of header.matchAll(/(?:W\/)?"(?<candidate>[^"]*)"/gv)) {
    if (groups?.['candidate'] === tag) {
      return true;
    }
  }
  return false;
}

/**
 * Whether a request reads: GET, or HEAD, which Fastify answers as it answers
 * GET.
 */
function isRead(request: FastifyRequest): boolean {
  return request.method === 'GET' || request.method === 'HEAD';
}

/** A Content-Type's media type, in lowercase, without its parameters. */
function mediaTypeOf(contentType: string | undefined): string | undefined {
  return contentType?.split(';', 1)[0]?.trim().toLowerCase();
}

/**
 * Why a request's body is of a type that its method doesn't take, or
 * `undefined` when there's no body or the method takes it. Fastify has refused
 * by now any type that no route takes.
 */
function mediaTypeRefusal({
  body,
  headers,
  method,
}: FastifyRequest): string | undefined {
  const mediaType = mediaTypeOf(headers['content-type']);
  if (body === undefined || mediaType === undefined) {
    return undefined;
  }
  const isMergePatch = mediaType === mergePatchMediaType;
  if (method === 'PATCH') {
    return isMergePatch
      ? undefined
      : `PATCH takes ${mergePatchMediaType}, not ${mediaType}.`;
  }
  return isMergePatch
    ? `${method} takes application/json, not ${mediaType}.`
    : undefined;
}

/**
 * Why `patch` can't apply to a resource whose members `schema` lists, or
 * `undefined` when it can: it names a member the resource doesn't have, or sets
 * one to `null` that `null` doesn't clear. Neither can one that isn't an
 * object: RFC 7396 would put it in place of the whole resource (section 2).
 */
function patchRefusal(
  schema: z.ZodObject<Readonly<Record<string, z.ZodType>>>,
  patch: unknown,
): string | undefined {
  if (typeof patch !== 'object' || patch === null || Array.isArray(patch)) {
    return "The patch isn't a JSON object.";
  }
  const members = new Map(Object.entries(schema.shape));
  for (const [name, value] of Object.entries(patch)) {
    const member = members.get(name);
    if (member === undefined) {
      return `The resource has no member ${name}.`;
    }
    // eslint-disable-next-line unicorn/no-null -- Whether null clears a member is whether its schema takes null.
    if (value === null && !member.safeParse(null).success) {
      return `${name} can't be cleared with null.`;
    }
  }
  return undefined;
}

/** The path of a request URL, without its query. */
function pathOf(url: string): string {
  const queryStart = url.indexOf('?');
  return queryStart === -1 ? url : url.slice(0, queryStart);
}

/**
 * `methods` in `methodOrder`, with HEAD wherever GET is, and OPTIONS, which
 * every path answers. None when `methods` is empty.
 */
function withImpliedMethods(methods: ReadonlySet<string>): string[] {
  return methods.size === 0
    ? []
    : methodOrder.filter(
        (method) =>
          methods.has(method) ||
          method === 'OPTIONS' ||
          (method === 'HEAD' && methods.has('GET')),
      );
}

/**
 * The route at `url`, `known` when an earlier route took it, with `methods`
 * added to those it answers.
 */
function withMethods(
  known: Route | undefined,
  url: string,
  methods: readonly string[],
): Route {
  return {
    methods: new Set([...(known?.methods ?? []), ...methods]),
    pattern: known?.pattern ?? new URLPattern({ pathname: url }),
  };
}
