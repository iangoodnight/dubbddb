import { HttpStatus } from '@dubbddb/contracts';
import { describe, expect, it } from 'vitest';

import type { ReceivedProblem } from '../../lib/api-client.ts';
import { ApiError } from '../../lib/api-client.ts';
import { m } from '../../lib/paraglide/messages.js';
import { isUnexpected, problemMessage } from '../../lib/problems.ts';
import { newerProblem, problemFor } from '../../testing/fixtures.ts';
import { startInstance } from '../start.ts';

/**
 * Answers a request that another site's page made, for one of the web app's
 * pages or for a server function, as Start's request middleware does. Rejects
 * with "Let through." when the middleware doesn't answer it.
 */
async function answerAnotherSite(
  handlerType: 'router' | 'serverFn',
): Promise<unknown> {
  const { requestMiddleware = [] } = await startInstance.getOptions();
  const [csrf] = requestMiddleware;
  return await csrf?.options.server?.({
    context: undefined,
    handlerType,
    next: () => {
      throw new Error('Let through.');
    },
    pathname: '/',
    request: new Request('https://dubbddb.test/', {
      headers: { 'sec-fetch-site': 'cross-site' },
    }),
  });
}

/**
 * Sends an `ApiError` with `problem` from the server to the browser, and returns
 * what the browser gets. The page carries plain data between them, as a
 * structured clone does.
 */
async function sendToBrowser(problem: ReceivedProblem): Promise<unknown> {
  const { serializationAdapters = [] } = await startInstance.getOptions();
  const error: unknown = new ApiError(problem);
  for (const adapter of serializationAdapters) {
    if (adapter.test(error)) {
      return adapter.fromSerializable(
        structuredClone(adapter.toSerializable(error)),
      );
    }
  }
  throw new Error('No adapter carries the error.');
}

describe('startInstance', () => {
  it.each([
    ['a code the page knows', problemFor('unavailable')],
    ["a code it doesn't know", newerProblem(HttpStatus.SERVICE_UNAVAILABLE)],
  ])(
    'carries an API error to the browser with its problem, for %s',
    async (_, problem) => {
      const error = await sendToBrowser(problem);
      expect(error).toBeInstanceOf(ApiError);
      expect(error).toHaveProperty('problem', problem);
      expect(problemMessage(error)).toBe(m.problemUnavailable());
      expect(isUnexpected(error)).toBe(true);
    },
  );

  it.each([
    ['a code the page knows', problemFor('rate_limited')],
    ["a code it doesn't know", newerProblem(HttpStatus.TOO_MANY_REQUESTS)],
  ])(
    "leaves the reader's own rate limit unreported, for %s",
    async (_, problem) => {
      const error = await sendToBrowser(problem);
      expect(isUnexpected(error)).toBe(false);
    },
  );

  it('refuses a call to a server function from another site', async () => {
    await expect(answerAnotherSite('serverFn')).resolves.toHaveProperty(
      'status',
      HttpStatus.FORBIDDEN,
    );
  });

  it('lets a link from another site through to a page', async () => {
    await expect(answerAnotherSite('router')).rejects.toThrow('Let through.');
  });
});
