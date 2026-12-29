import type { ReadonlyDeep } from '@dubbddb/contracts';
import type { Database, Kysely } from '@dubbddb/db';
import type { Driver } from '@dubbddb/graph';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type {
  FastifyBaseLogger,
  FastifyInstance,
  FastifyTypeProvider,
  RawReplyDefaultExpression,
  RawRequestDefaultExpression,
  RawServerDefault,
} from 'fastify';
import Fastify from 'fastify';
import {
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { randomUUID } from 'node:crypto';
import type { z } from 'zod';

import { applyAccess, applyOriginCheck } from './access.ts';
import { accountRoutes } from './account.ts';
import { accountsRoutes } from './accounts.ts';
import { authRoutes } from './auth.ts';
import { applyClosing } from './closing.ts';
import { applyConventions, mergePatchMediaType } from './conventions.ts';
import { applyCsrfCheck, csrfTokenHeader } from './csrf.ts';
import {
  handleConnectionError,
  handleRoutingError,
  headLimit,
} from './early-errors.ts';
import type { LogLevel } from './environment.ts';
import { healthRoute } from './health.ts';
import { invitationRoutes } from './invitations.ts';
import type { Auth } from './lib/auth/auth.ts';
import { applyLoadShedding } from './load-shedding.ts';
import { describeRoutes } from './openapi.ts';
import { peopleRoutes } from './people.ts';
import { handleError } from './problems.ts';
import type { ReaderOptions } from './readers.ts';
import { readerAddress } from './readers.ts';

/** The Fastify app, typed for Zod schemas. */
export type App = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
  ZodReadonlyReplies
>;

/**
 * What `buildApp` needs. The caller owns both database clients and closes them
 * after the app.
 */
export interface AppOptions {
  /**
   * Accounts and sign-in. Without them, as in the tests of public routes, the
   * API serves no account routes, and a route that needs an account answers
   * `401`.
   */
  readonly auth?: Auth | undefined;
  readonly commit?: string | undefined;
  /** Origins whose pages may call the API. */
  readonly corsOrigins: readonly string[];
  readonly database: Kysely<Database>;
  /**
   * How long requests in flight have to finish once the app starts to close, in
   * milliseconds, before their connections are closed. There's no limit when
   * it's left out, as in tests.
   */
  readonly finishWithin?: number;
  readonly graph: Driver;
  /** How long each database has to answer `GET /health`, in milliseconds. */
  readonly healthCheckTimeout?: number;
  /** Logs nothing when left out, as in tests. */
  readonly logLevel?: LogLevel;
  /**
   * Whether every response asks search engines not to index it, as staging's
   * do, and production's until the release candidate (ADR 0019).
   */
  readonly noindex?: boolean;
  /**
   * How many requests a client may make in each window of `timeWindow`
   * milliseconds.
   */
  readonly rateLimit?: { readonly max: number; readonly timeWindow: number };
  /**
   * How the rate limit tells readers apart. Left out, as in tests, it counts
   * the address each request was connected from.
   */
  readonly readers?: ReaderOptions;
  /**
   * How long the event loop may go without catching up before the API sheds
   * load, in milliseconds (ADR 0027). There's no limit when it's left out, as
   * in tests, so that a busy machine can't fail a test about something else.
   */
  readonly shedLoadAfter?: number;
  readonly version: string;
}

/**
 * Types a route's request and reply from its Zod schemas, as
 * fastify-type-provider-zod's provider does, with the reply read-only all the
 * way down, as the contracts' types are: Fastify serializes what a route
 * answers, and never changes it.
 */
export interface ZodReadonlyReplies extends FastifyTypeProvider {
  readonly serializer: this['schema'] extends z.ZodType
    ? ReadonlyDeep<z.output<this['schema']>>
    : unknown;
  readonly validator: this['schema'] extends z.ZodType
    ? z.output<this['schema']>
    : unknown;
}

/**
 * The most bytes a request's body may hold: 1 MiB. Fastify's default is the
 * same, and it's set here so that an update of Fastify can't change what the
 * API takes.
 */
const bodyLimit = 1_048_576;

const defaultRateLimit = { max: 300, timeWindow: 60_000 };

/**
 * How long each database has to answer `GET /health` unless `buildApp` is told
 * otherwise, in milliseconds.
 */
const defaultHealthCheckTimeout = 2_000;

/**
 * Builds the API without listening, so tests can send it requests with
 * `app.inject()`. Every route follows the conventions in
 * docs/conventions/http-api.md, and every error, including an unknown route, is
 * answered with problem details. Each request gets a UUID, which the logs and
 * any problem's instance carry. `app.swagger()` returns the OpenAPI document,
 * whose version is `options.version`.
 */
export async function buildApp(options: AppOptions): Promise<App> {
  const app: App = Fastify({
    bodyLimit,
    clientErrorHandler: (error, socket) => {
      handleConnectionError(error, socket, app.log);
    },
    frameworkErrors: handleRoutingError,
    genReqId: () => randomUUID(),
    http: { maxHeaderSize: headLimit },
    logger:
      options.logLevel === undefined ? false : { level: options.logLevel },
    // A request that comes on an open connection while the API shuts down gets
    // its usual answer, and then the connection closes (closing.ts). server.ts
    // closes the databases only after the app.
    return503OnClosing: false,
    // Any id that Node lets in, so that its route's schema refuses a long one
    // as it does any other that isn't a UUID, not the router with a 414.
    routerOptions: { maxParamLength: headLimit },
  }).withTypeProvider<ZodReadonlyReplies>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler(handleError);
  // CORS headers go on first, so a browser can read even a rejection. The
  // conventions answer OPTIONS, preflights included, from the route table.
  // Pages from those origins send the session cookie on the requests that
  // need it, so CORS lets them (ADR 0016), and read the CSRF token that goes
  // with it (ADR 0028). Better Auth's limits answer with X-Retry-After.
  await app.register(cors, {
    credentials: true,
    exposedHeaders: ['ETag', 'Retry-After', csrfTokenHeader, 'X-Retry-After'],
    origin: [...options.corsOrigins],
    preflight: false,
  });
  await app.register(helmet);
  if (options.noindex ?? false) {
    app.addHook('onSend', async (_request, reply, payload) => {
      reply.header('x-robots-tag', 'noindex');
      return payload;
    });
  }
  applyClosing(app, options.finishWithin);
  applyLoadShedding(app, options.shedLoadAfter);
  const readers = options.readers ?? {};
  await app.register(rateLimit, {
    ...(options.rateLimit ?? defaultRateLimit),
    keyGenerator: (request) => readerAddress(request, readers),
  });
  applyOriginCheck(app, [
    ...options.corsOrigins,
    ...(options.auth === undefined
      ? []
      : [new URL(options.auth.baseUrl).origin]),
  ]);
  applyCsrfCheck(app, options.auth);
  applyAccess(app, options.auth);
  // Writes take JSON alone (ADR 0016). Fastify also reads text/plain unless it's
  // told not to, and a page on another site can send that without a preflight.
  app.removeContentTypeParser('text/plain');
  // A JSON merge patch is JSON, which PATCH routes take.
  app.addContentTypeParser(
    mergePatchMediaType,
    { parseAs: 'string' },
    app.getDefaultJsonParser('error', 'error'),
  );
  await describeRoutes(app, {
    cookieName: options.auth?.cookieName,
    version: options.version,
  });
  applyConventions(app);
  healthRoute(app, {
    answerWithin: options.healthCheckTimeout ?? defaultHealthCheckTimeout,
    commit: options.commit,
    database: options.database,
    graph: options.graph,
    version: options.version,
  });
  peopleRoutes(app, { database: options.database, graph: options.graph });
  if (options.auth !== undefined) {
    await authRoutes(app, options.auth, readers);
    accountRoutes(app, { database: options.database });
    accountsRoutes(app, { database: options.database });
    invitationRoutes(app, { auth: options.auth, database: options.database });
  }
  return app;
}
