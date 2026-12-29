import type { ProblemCode } from '@dubbddb/contracts';
import {
  isClientError,
  problemCodeSchema,
  problemSchema,
  problemTypes,
  readerHeaders,
} from '@dubbddb/contracts';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { z } from 'zod';

import { parseEnvironment } from '../config/environment.ts';
import { readServerEnvironment } from '../config/server-environment.ts';

import type { Received } from './received.ts';
import { received } from './received.ts';

/**
 * A problem as the API sends it, which may be newer than this page: `code` and
 * `status` can be ones that the contracts don't list yet.
 */
const receivedProblemSchema = problemSchema.extend({
  code: z.string(),
  status: z.int(),
});

/** Problem details from the API, with a code this page may not know. */
export type ReceivedProblem = Readonly<z.infer<typeof receivedProblemSchema>>;

/**
 * The codes that say what their status says and no more, so each can stand in
 * for a code with its status that this page doesn't know. The codes for `409`
 * and `422` each name one problem, so none of them can, and those for `400` and
 * `500` stand in for their whole class.
 */
const generalCodes = [
  'content_too_large',
  'forbidden',
  'headers_too_large',
  'method_not_allowed',
  'not_found',
  'precondition_failed',
  'rate_limited',
  'request_timeout',
  'unauthenticated',
  'unavailable',
  'unsupported_media_type',
] as const satisfies readonly ProblemCode[];

const generalCodesByStatus: ReadonlyMap<number, ProblemCode> = new Map(
  generalCodes.map((code) => [problemTypes[code].status, code] as const),
);

/**
 * An error response from the API, with its problem details. Components show the
 * message for its `code`, never its English `title` or `detail` (ADR 0006).
 */
export class ApiError extends Error {
  /**
   * The code to act on: the problem's own when this page knows it, and the
   * general one for the problem's status otherwise.
   */
  readonly code: ProblemCode;

  /** The problem as the API sent it. */
  readonly problem: ReceivedProblem;

  /** An error for `problem`, with its English `detail` as the message. */
  constructor(problem: ReceivedProblem, options?: ErrorOptions) {
    super(problem.detail, options);
    this.code = knownCode(problem);
    this.name = 'ApiError';
    this.problem = problem;
  }
}

const { apiUrl } = parseEnvironment(import.meta.env);

/**
 * The headers that pass along the reader a page renders for, so the API counts
 * each reader rather than the web server against its rate limit (ADR 0019).
 * Only the web server sends them, and only when it knows both the reader's
 * address and the secret it shares with the API. The browser's own requests
 * carry its address.
 */
const forwardingHeaders = createIsomorphicFn()
  .server((): Record<string, string> => {
    const { clientAddressHeader, forwardingSecret } = readServerEnvironment();
    const reader =
      clientAddressHeader === undefined
        ? undefined
        : getRequestHeader(clientAddressHeader);
    return reader === undefined || forwardingSecret === undefined
      ? {}
      : {
          [readerHeaders.address]: reader,
          [readerHeaders.secret]: forwardingSecret,
        };
  })
  .client(() => ({}));

/**
 * Reads `path` from the API and parses the body with `schema`, the response's
 * schema from `@dubbddb/contracts` (ADR 0004). The body may be newer than this
 * page, so `received()` says what each part that the page doesn't know reads
 * as. Throws an `ApiError` for an error response, and a Zod error for a body
 * that doesn't match its schema in any other way.
 */
export async function getFromApi<Output>(
  path: string,
  schema: z.ZodType<Output>,
): Promise<Received<Output>> {
  const response = await fetch(new URL(path, apiUrl), {
    headers: {
      accept: 'application/json, application/problem+json',
      ...forwardingHeaders(),
    },
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    throw new ApiError(receivedProblemSchema.parse(body));
  }
  return received(schema).parse(body);
}

/**
 * The code that this page acts on for a problem with `code` and `status`. A
 * code it doesn't know counts as the general one for `status`. Without one, it
 * counts as the code for the `400` or the `500` that begins its class, as RFC
 * 9110 has a client treat a status that it doesn't recognize (section 15).
 */
function knownCode({ code, status }: ReceivedProblem): ProblemCode {
  return (
    problemCodeSchema.safeParse(code).data ??
    generalCodesByStatus.get(status) ??
    (isClientError(status) ? 'invalid_request' : 'internal_error')
  );
}
