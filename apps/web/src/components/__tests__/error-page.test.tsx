import type { Problem, ProblemCode } from '@dubbddb/contracts';

import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ApiProblem } from '../../lib/api-client.ts';
import { m } from '../../lib/paraglide/messages.js';
import { renderPage } from '../../testing/render.tsx';
import { ErrorPage } from '../error-page.tsx';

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
