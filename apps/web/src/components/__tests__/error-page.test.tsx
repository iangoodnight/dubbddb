import type { Problem, ProblemCode } from '@dubbddb/contracts';
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ApiError } from '../../lib/api-client.ts';
import { reportError } from '../../lib/monitoring/browser.ts';
import { m } from '../../lib/paraglide/messages.js';
import { renderPage } from '../../testing/render.tsx';
import { ErrorPage } from '../error-page.tsx';

vi.mock(import('../../lib/monitoring/browser.ts'), () => ({
  reportError: vi.fn<typeof reportError>(),
}));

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

describe('the error page', () => {
  it("says what went wrong in the reader's language", async () => {
    renderPage(<ErrorPage error={problem('unavailable')} />);
    const main = await screen.findByRole('main');
    expect(main).toContainElement(
      screen.getByRole('heading', { level: 1, name: m.errorTitle() }),
    );
    expect(screen.getByText(m.problemUnavailable())).toBeInTheDocument();
    expect(screen.queryByText('In English, for developers.')).toBeNull();
  });

  it('reports an unexpected error', async () => {
    const error = problem('unavailable');
    renderPage(<ErrorPage error={error} />);
    await screen.findByRole('main');
    expect(reportError).toHaveBeenCalledWith(error);
  });

  it("doesn't report an entry that isn't there", async () => {
    renderPage(<ErrorPage error={problem('not_found')} />);
    await screen.findByRole('main');
    expect(reportError).not.toHaveBeenCalled();
  });
});
