import type {
  ConnectionError,
  FastifyBaseLogger,
  FastifyError,
  FastifyReply,
  FastifyRequest,
} from 'fastify';
import { randomUUID } from 'node:crypto';
import { STATUS_CODES } from 'node:http';
import type { Socket } from 'node:net';

import { pathOf } from './conventions.ts';
import type { Refusal } from './problems.ts';
import { problemMediaType, problemOf, sendProblem } from './problems.ts';

/**
 * What a request's URL and headers have to stay under together, in bytes: 16
 * KiB. Node's default is the same, and it's set here so that an update of Node
 * can't change what the API takes.
 */
export const headLimit = 16_384;

/** What a client learns when Node gives up on its request, by Node's code. */
const refusals: ReadonlyMap<string, Refusal> = new Map([
  [
    'ERR_HTTP_REQUEST_TIMEOUT',
    { code: 'request_timeout', detail: 'The request took too long to arrive.' },
  ],
  [
    'HPE_HEADER_OVERFLOW',
    {
      code: 'headers_too_large',
      detail: `The URL and headers have to stay under ${String(headLimit)} bytes.`,
    },
  ],
]);

/**
 * What a client learns after any other code. Node reports a method it doesn't
 * know as it does a line that isn't HTTP at all, so both end here.
 */
const unreadable: Refusal = {
  code: 'invalid_request',
  detail: "The request can't be read as HTTP/1.1.",
};

/**
 * Answers a connection when Node's HTTP parser refuses what it sent, or stops
 * waiting for it, and then closes it. Fastify has no request or reply for one,
 * so this writes the response itself, and gives the request its id. It logs the
 * error's code alone, since the error holds what the client sent, cookies
 * included.
 */
export function handleConnectionError(
  error: ConnectionError,
  socket: Socket,
  log: FastifyBaseLogger,
): void {
  // The client has gone, or has its answer: Node also refuses whatever it sends
  // after a request that can't be read.
  if (!socket.writable) {
    return;
  }
  const requestId = randomUUID();
  log.info(
    { code: error.code, reqId: requestId },
    "The request couldn't be read.",
  );
  const problem = problemOf(refusals.get(error.code) ?? unreadable, requestId);
  const body = JSON.stringify(problem);
  const head = [
    `HTTP/1.1 ${String(problem.status)} ${STATUS_CODES[problem.status] ?? ''}`,
    'Cache-Control: no-store',
    'Connection: close',
    `Content-Length: ${String(Buffer.byteLength(body))}`,
    `Content-Type: ${problemMediaType}; charset=utf-8`,
    `Date: ${new Date().toUTCString()}`,
  ];
  socket.write([...head, '', body].join('\r\n'));
  // Closes the connection once the answer is out, so that it can't be cut off.
  socket.destroySoon();
}

/**
 * Answers a request whose path Fastify's router can't parse, such as one that
 * doesn't decode, so it never looks for a route. No other error of the router's
 * gets here: it takes an id of any length that Node lets in, and no route has
 * constraints.
 *
 * Fastify runs no hooks for one, so the answer gets its `Cache-Control` here,
 * and carries no CORS headers. Nor does Fastify mark the answer as the last on
 * its connection while the API shuts down, as it does once a request has a
 * route, so this always does. The detail names the path alone, since Fastify's
 * message repeats the query.
 */
export function handleRoutingError(
  _error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
): void {
  reply.headers({ 'cache-control': 'no-store', connection: 'close' });
  // eslint-disable-next-line @typescript-eslint/no-floating-promises -- Fastify's router takes no promise, and a reply settles once it's sent.
  sendProblem(
    reply,
    'invalid_request',
    `The path ${pathOf(request.url)} can't be parsed.`,
  );
}
