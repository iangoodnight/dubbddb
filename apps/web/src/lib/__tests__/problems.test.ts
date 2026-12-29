import type { Problem, ProblemCode } from '@dubbddb/contracts';
import { HttpStatus } from '@dubbddb/contracts';
import { describe, expect, it } from 'vitest';

import { newerProblem } from '../../testing/fixtures.ts';
import { ApiError } from '../api-client.ts';
import { m } from '../paraglide/messages.js';
import { isUnexpected, problemMessage } from '../problems.ts';

function problem(code: ProblemCode): ApiError {
  const details: Problem = {
    code,
    detail: 'In English, for developers.',
    status: 500,
    title: 'Problem',
    type: '/problems/test',
  };
  return new ApiError(details);
}

describe('problemMessage', () => {
  it.each([
    ['content_too_large', m.problemUnexpected()],
    ['headers_too_large', m.problemUnexpected()],
    ['internal_error', m.problemUnexpected()],
    ['invalid_body', m.problemUnexpected()],
    ['invalid_request', m.problemUnexpected()],
    ['method_not_allowed', m.problemUnexpected()],
    ['not_found', m.problemNotFound()],
    ['precondition_failed', m.problemUnexpected()],
    ['rate_limited', m.problemRateLimited()],
    ['request_timeout', m.problemUnexpected()],
    ['unavailable', m.problemUnavailable()],
  ] as const)('has a message for %s', (code, message) => {
    expect(problemMessage(problem(code))).toBe(message);
  });

  it.each([
    [HttpStatus.NOT_FOUND, m.problemNotFound()],
    [HttpStatus.CONFLICT, m.problemUnexpected()],
    [HttpStatus.TOO_MANY_REQUESTS, m.problemRateLimited()],
    [HttpStatus.BAD_GATEWAY, m.problemUnexpected()],
    [HttpStatus.SERVICE_UNAVAILABLE, m.problemUnavailable()],
  ] as const)(
    "goes by the status %i for a code it doesn't know",
    (status, message) => {
      const error = new ApiError(newerProblem(status));
      expect(problemMessage(error)).toBe(message);
    },
  );

  it('has a message for an error without a problem', () => {
    expect(problemMessage(new TypeError('Failed to fetch'))).toBe(
      m.problemUnexpected(),
    );
  });
});

describe('isUnexpected', () => {
  it.each([
    ['content_too_large', true],
    ['headers_too_large', true],
    ['internal_error', true],
    ['invalid_body', true],
    ['invalid_request', true],
    ['method_not_allowed', true],
    ['not_found', false],
    ['precondition_failed', true],
    ['rate_limited', false],
    ['request_timeout', true],
    ['unavailable', true],
  ] as const)('says whether %s is a fault', (code, unexpected) => {
    expect(isUnexpected(problem(code))).toBe(unexpected);
  });

  it.each([
    [HttpStatus.NOT_FOUND, false],
    [HttpStatus.CONFLICT, true],
    [HttpStatus.TOO_MANY_REQUESTS, false],
    [HttpStatus.BAD_GATEWAY, true],
    [HttpStatus.SERVICE_UNAVAILABLE, true],
  ] as const)(
    "goes by the status %i for a code it doesn't know",
    (status, unexpected) => {
      const error = new ApiError(newerProblem(status));
      expect(isUnexpected(error)).toBe(unexpected);
    },
  );

  it('counts any other error as a fault', () => {
    expect(isUnexpected(new Error('Broken.'))).toBe(true);
  });
});
