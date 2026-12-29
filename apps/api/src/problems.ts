import type { Problem, ProblemCode } from '@dubbddb/contracts';
import { HttpStatus, isClientError, problemTypes } from '@dubbddb/contracts';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

/** The media type of every error response (RFC 9457). */
export const problemMediaType = 'application/problem+json';

/** How long a client should wait before it retries after a `503`. */
export const retryAfterSeconds = 10;

/**
 * A problem to answer a request with, thrown where the code can't send it, such
 * as inside a transaction, which it rolls back.
 */
export class ProblemError extends Error {
  readonly code: ProblemCode;

  /**
   * The problem's status, by which Sentry tells a request at fault from an
   * error to report.
   */
  readonly statusCode: HttpStatus;

  /** The problem `code`, with `detail` for what went wrong this time. */
  constructor(code: ProblemCode, detail: string, options?: ErrorOptions) {
    super(detail, options);
    this.code = code;
    this.name = 'ProblemError';
    this.statusCode = problemTypes[code].status;
  }
}

/**
 * Turns an error that reached Fastify into problem details. A `ProblemError`
 * says which, and another client error keeps its message. Any other error is
 * logged and answered without its message, which could expose the API's
 * internals.
 */
export function handleError(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (error instanceof ProblemError) {
    return sendProblem(reply, error.code, error.message);
  }
  if (hasZodFastifySchemaValidationErrors(error)) {
    return sendSchemaProblem(error, request, reply);
  }
  if (error.statusCode === HttpStatus.TOO_MANY_REQUESTS) {
    return sendProblem(reply, 'rate_limited', error.message);
  }
  if (error.statusCode === HttpStatus.CONTENT_TOO_LARGE) {
    return sendProblem(
      reply,
      'content_too_large',
      `The body is over the limit of ${String(request.routeOptions.bodyLimit)} bytes.`,
    );
  }
  if (error.statusCode === HttpStatus.UNSUPPORTED_MEDIA_TYPE) {
    return sendProblem(
      reply,
      'unsupported_media_type',
      'A write takes JSON: application/json, or application/merge-patch+json for PATCH.',
    );
  }
  if (error.statusCode !== undefined && isClientError(error.statusCode)) {
    return sendProblem(reply, 'invalid_request', error.message);
  }
  request.log.error({ err: error }, 'The request failed unexpectedly.');
  return sendProblem(
    reply,
    'internal_error',
    'The API failed unexpectedly. Its logs record this instance.',
  );
}

/**
 * Sends the problem details for `code`. The instance names the reply's request,
 * so a reported error leads to its log lines.
 */
export function sendProblem(
  reply: FastifyReply,
  code: ProblemCode,
  detail: string,
): FastifyReply {
  const { status, title } = problemTypes[code];
  const problem: Problem = {
    code,
    detail,
    instance: `urn:uuid:${reply.request.id}`,
    status,
    title,
    type: problemType(code),
  };
  return reply.code(status).type(problemMediaType).send(problem);
}

/**
 * The type URI for `code`, a path on the API such as `/problems/not-found`.
 * RFC 9457 allows a relative reference that carries the full path.
 */
function problemType(code: ProblemCode): string {
  return `/problems/${code.replaceAll('_', '-')}`;
}

/**
 * Answers a request that one of its route's schemas refused, by where it went
 * wrong. A body that arrived and fails its schema is content that the API
 * understands and can't process, a 422 (RFC 9110, 15.5.21), so a client can
 * tell a value to correct from a request it built wrong: a path or query
 * parameter that fails, or no body at all, is a 400.
 */
function sendSchemaProblem(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (error.validationContext !== 'body') {
    return sendProblem(reply, 'invalid_request', error.message);
  }
  // The schema gets a missing body as null, the same as a body of JSON's null.
  return request.body === undefined
    ? sendProblem(reply, 'invalid_request', 'The request has no body.')
    : sendProblem(reply, 'invalid_body', error.message);
}
