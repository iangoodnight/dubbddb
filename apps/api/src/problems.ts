import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

import {
  type Problem,
  type ProblemCode,
  problemTypes,
} from '@dubbddb/contracts';
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod';

/**
The media type of every error response (RFC 9457).
*/
export const problemMediaType = 'application/problem+json';

/**
How long a client should wait before retrying while the API sheds load.
*/
const retryAfterSeconds = 10;

/**
Turns an error that reached Fastify into problem details. A client error keeps
its message. Any other error is logged and answered without its message, which
could expose the API's internals.
*/
export function handleError(
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  if (hasZodFastifySchemaValidationErrors(error)) {
    return sendProblem(request, reply, 'invalid_request', error.message);
  }
  if (error.statusCode === 429) {
    return sendProblem(request, reply, 'rate_limited', error.message);
  }
  if (
    error.statusCode !== undefined &&
    error.statusCode >= 400 &&
    error.statusCode < 500
  ) {
    return sendProblem(request, reply, 'invalid_request', error.message);
  }
  request.log.error({ err: error }, 'The request failed unexpectedly.');
  return sendProblem(
    request,
    reply,
    'internal_error',
    'The API failed unexpectedly. Its logs record this instance.',
  );
}

/**
Answers a request that no route matches.
*/
export function handleNotFound(
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  return sendProblem(
    request,
    reply,
    'not_found',
    `No route matches ${request.method} ${pathOf(request.url)}.`,
  );
}

/**
Answers while @fastify/under-pressure sheds load.
*/
export function handlePressure(
  request: FastifyRequest,
  reply: FastifyReply,
): FastifyReply {
  void reply.header('retry-after', String(retryAfterSeconds));
  return sendProblem(
    request,
    reply,
    'unavailable',
    'The API is overloaded. Retry after the time in Retry-After.',
  );
}

/**
The type URI for `code`, a path on the API such as `/problems/not-found`.
RFC 9457 allows a relative reference that carries the full path.
*/
export function problemType(code: ProblemCode): string {
  return `/problems/${code.replaceAll('_', '-')}`;
}

/**
Sends the problem details for `code`. The instance names the request, so a
reported error leads to its log lines.
*/
export function sendProblem(
  request: FastifyRequest,
  reply: FastifyReply,
  code: ProblemCode,
  detail: string,
): FastifyReply {
  const { status, title } = problemTypes[code];
  const problem: Problem = {
    code,
    detail,
    instance: `urn:uuid:${request.id}`,
    status,
    title,
    type: problemType(code),
  };
  return reply.code(status).type(problemMediaType).send(problem);
}

/**
The path of a request URL, without its query.
*/
function pathOf(url: string): string {
  const queryStart = url.indexOf('?');
  return queryStart === -1 ? url : url.slice(0, queryStart);
}
