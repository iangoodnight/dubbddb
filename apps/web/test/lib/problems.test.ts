import type { Problem, ProblemCode } from '@dubbddb/contracts';

import { describe, expect, it } from 'vitest';

import { ApiProblem } from '../../src/lib/api-client.ts';
import { m } from '../../src/lib/paraglide/messages.js';
import { problemMessage } from '../../src/lib/problems.ts';

function problem(code: ProblemCode): ApiProblem {
  const details: Problem = {
    code,
    detail: 'In English, for developers.',
    status: 500,
    title: 'Problem',
    type: '/problems/test',
  };
  return new ApiProblem(details);
}

describe('problemMessage', () => {
  it.each([
    ['internal_error', m.problemUnexpected()],
    ['invalid_request', m.problemUnexpected()],
    ['method_not_allowed', m.problemUnexpected()],
    ['not_found', m.problemNotFound()],
    ['rate_limited', m.problemRateLimited()],
    ['unavailable', m.problemUnavailable()],
  ] as const)('has a message for %s', (code, message) => {
    expect(problemMessage(problem(code))).toBe(message);
  });

  it('has a message for an error without a problem', () => {
    expect(problemMessage(new TypeError('Failed to fetch'))).toBe(
      m.problemUnexpected(),
    );
  });
});
