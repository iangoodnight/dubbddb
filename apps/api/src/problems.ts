import type { Problem, ProblemCode } from '@dubbddb/contracts';
import { HttpStatus, isClientError, problemTypes } from '@dubbddb/contracts';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

/** The media type of every error response (RFC 9457). */
export const problemMediaType = 'application/problem+json';

/** How long a client should wait before retrying while the API sheds load. */
export const retryAfterSeconds = 10;

/**
 * Turns an error that reached Fastify into problem details. A client error
 * keeps its message. Any other error is logged and answered without its
 * message, which could expose the API's internals.
 */
export function handleError(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (hasZodFastifySchemaValidationErrors(error)) {
    return sendSchemaProblem(error, request, reply);
  }
  if (error.statusCode === HttpStatus.TOO_MANY_REQUESTS) {
    return sendProblem(reply, 'rate_limited', error.message);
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
 * The problem to answer with while `@fastify/under-pressure` sheds load. The
 * plugin sends whatever this returns. Sending the reply here too would send it
 * twice, and the client would get a 500.
 */
export function handlePressure(
  _request: FastifyRequest,
  reply: FastifyReply,
): Problem {
  reply.header('retry-after', String(retryAfterSeconds));
  return problemFor(
    reply,
    'unavailable',
    'The API is overloaded. Retry after the time in Retry-After.',
  );
}

/** Sends the problem details for `code`. */
export function sendProblem(
  reply: FastifyReply,
  code: ProblemCode,
  detail: string,
): FastifyReply {
  return reply.send(problemFor(reply, code, detail));
}

/**
 * The problem details for `code`, with `reply` given their status and type. The
 * instance names the reply's request, so a reported error leads to its log
 * lines.
 */
function problemFor(
  reply: FastifyReply,
  code: ProblemCode,
  detail: string,
): Problem {
  const { status, title } = problemTypes[code];
  reply.code(status).type(problemMediaType);
  return {
    code,
    detail,
    instance: `urn:uuid:${reply.request.id}`,
    status,
    title,
    type: problemType(code),
  };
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
