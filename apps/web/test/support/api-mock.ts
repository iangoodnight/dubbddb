import {
  HttpStatus,
  type Problem,
  type ProblemCode,
  problemTypes,
} from '@dubbddb/contracts';
import { http, HttpResponse, type JsonBodyType } from 'msw';
import { setupServer } from 'msw/node';

import { ids, wren, wrenNeighborhood } from './fixtures.ts';

/**
The address that vitest.config.ts gives the web app for the API.
*/
export const apiUrl = 'https://api.dubbddb.test';

/**
The URLs of the requests the mock API has answered since the last test, in
order.
*/
export const requests: string[] = [];

/**
A stand-in for the API at the network level, so the web app's own fetch calls
run unchanged. It answers for Wren from the fixtures, and fails a test that
requests anything else.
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
Makes every request to the mock API answer with `body` and the status `OK`.
*/
export function answerWith(body: JsonBodyType): void {
  api.use(
    http.get(`${apiUrl}/*`, ({ request }) => {
      requests.push(request.url);
      return HttpResponse.json(body, { status: HttpStatus.OK });
    }),
  );
}

/**
Makes every request to the mock API fail with the problem for `code`, as the
API sends it.
*/
export function failWith(code: ProblemCode): Problem {
  const { status, title } = problemTypes[code];
  const problem: Problem = {
    code,
    detail: `A ${code} problem, for the test.`,
    status,
    title,
    type: `/problems/${code.replaceAll('_', '-')}`,
  };
  api.use(
    http.get(`${apiUrl}/*`, ({ request }) => {
      requests.push(request.url);
      return HttpResponse.json(problem, {
        headers: { 'content-type': 'application/problem+json' },
        status,
      });
    }),
  );
  return problem;
}
