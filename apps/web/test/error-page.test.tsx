import type { Problem, ProblemCode } from '@dubbddb/contracts';

import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ApiProblem } from '../src/api/client.ts';
import { ErrorPage } from '../src/error-page.tsx';
import { problemMessage } from '../src/i18n/problems.ts';
import { m } from '../src/paraglide/messages.js';
import { renderPage } from './render.tsx';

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

describe('the error page', () => {
  it("says what went wrong in the reader's language", async () => {
    renderPage(<ErrorPage error={problem('unavailable')} />);
    expect(await screen.findByRole('main')).toContainElement(
      screen.getByRole('heading', { level: 1, name: m.errorTitle() }),
    );
    expect(screen.getByText(m.problemUnavailable())).toBeInTheDocument();
    expect(screen.queryByText('In English, for developers.')).toBeNull();
  });
});
