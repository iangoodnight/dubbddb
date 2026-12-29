import type { Problem, ProblemCode } from '@dubbddb/contracts';
import { HttpStatus } from '@dubbddb/contracts';
import type { JsonBodyType } from 'msw';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import type { ReceivedProblem } from '../lib/api-client.ts';

import { ids, problemFor, wren, wrenNeighborhood } from './fixtures.ts';

/** The address that vitest.config.ts gives the web app for the API. */
export const apiUrl = 'https://api.dubbddb.test';

/**
 * The URLs of the requests the mock API has answered since the last test, in
 * order.
 */
export const requests: string[] = [];

/**
 * A stand-in for the API at the network level, so the web app's own fetch calls
 * run unchanged. It answers for Wren from the fixtures, and fails a test that
 * requests anything else.
 */
export const api = setupServer(
  http.get(`${apiUrl}/v1/people/${ids.wren}`, ({ request }) => {
    requests.push(request.url);
    return HttpResponse.json(wren);
  }),
  http.get(`${apiUrl}/v1/people/${ids.wren}/neighborhood`, ({ request }) => {
    requests.push(request.url);
    return HttpResponse.json(wrenNeighborhood);
  }),
);

/**
 * Makes every request to the mock API, or each one for `path`, answer with
 * `body` and the status `OK`.
 */
export function answerWith(body: JsonBodyType, path = '/*'): void {
  api.use(
    http.get(`${apiUrl}${path}`, ({ request }) => {
      requests.push(request.url);
      return HttpResponse.json(body, { status: HttpStatus.OK });
    }),
  );
}

/**
 * Makes every request to the mock API fail with the problem for `code`, as the
 * API sends it.
 */
export function failWith(code: ProblemCode): Problem {
  const problem = problemFor(code);
  failWithProblem(problem);
  return problem;
}

/** Makes every request to the mock API fail with `problem`. */
export function failWithProblem(problem: ReceivedProblem): void {
  api.use(
    http.get(`${apiUrl}/*`, ({ request }) => {
      requests.push(request.url);
      return HttpResponse.json(problem, {
        headers: { 'content-type': 'application/problem+json' },
        status: problem.status,
      });
    }),
  );
}
