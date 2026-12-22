import type { Problem } from '@dubbddb/contracts';
import { problemSchema, readerHeaders } from '@dubbddb/contracts';
import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import type { z } from 'zod';

import { parseEnvironment } from '../config/environment.ts';
import { readServerEnvironment } from '../config/server-environment.ts';

/**
 * An error response from the API, with its problem details. Components show the
 * message for its `code`, never its English `title` or `detail` (ADR 0006).
 */
export class ApiError extends Error {
  readonly problem: Problem;

  /** An error for `problem`, with its English `detail` as the message. */
  constructor(problem: Problem, options?: ErrorOptions) {
    super(problem.detail, options);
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
 * schema from `@dubbddb/contracts` (ADR 0004). Throws an `ApiError` for an
 * error response, and a Zod error for a body that doesn't match its schema.
 */
export async function getFromApi<Output>(
  path: string,
  schema: z.ZodType<Output>,
): Promise<Output> {
  const response = await fetch(new URL(path, apiUrl), {
    headers: {
      accept: 'application/json, application/problem+json',
      ...forwardingHeaders(),
    },
  });
  const body: unknown = await response.json();
  if (!response.ok) {
    throw new ApiError(problemSchema.parse(body));
  }
  return schema.parse(body);
}
