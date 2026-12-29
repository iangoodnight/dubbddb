import { createSerializationAdapter } from '@tanstack/react-router';
import { createCsrfMiddleware, createStart } from '@tanstack/react-start';

import type { ReceivedProblem } from '../lib/api-client.ts';
import { ApiError } from '../lib/api-client.ts';

/**
 * Carries an `ApiError` from the server to the browser with its problem, so a
 * page that failed on the server says the same thing once it hydrates, and is
 * reported for what it was. Of any other error, the router sends only the
 * message.
 */
const apiErrorAdapter = createSerializationAdapter<ApiError, ReceivedProblem>({
  fromSerializable: (problem) => new ApiError(problem),
  key: 'ApiError',
  test: (value) => value instanceof ApiError,
  toSerializable: ({ problem }) => problem,
});

/**
 * Refuses a call to a server function from another site's page. Start checks
 * that by itself only in an app without a start entry, so this one has to list
 * the check. The web app has no server functions yet (ADR 0009).
 */
const csrfMiddleware = createCsrfMiddleware({
  filter: ({ handlerType }) => handlerType === 'serverFn',
});

/** Start's options, which the server and the browser both read. */
export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware],
  serializationAdapters: [apiErrorAdapter],
}));
