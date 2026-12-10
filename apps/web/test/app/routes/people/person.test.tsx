import { takeConsoleCalls } from '@dubbddb/testing/console';
import { RouterProvider } from '@tanstack/react-router';
import {
  render,
  type RenderOptions,
  type RenderResult,
  screen,
} from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { getRouter } from '../../../../src/app/router.ts';
import { ApiProblem } from '../../../../src/lib/api-client.ts';
import { m } from '../../../../src/lib/paraglide/messages.js';
import { failWith } from '../../../support/api-mock.ts';
import { ids } from '../../../support/fixtures.ts';

// The document in __root.tsx takes over the page's <html> and <body>, which
// would remove what the test renders, and its head runs the appearance script.
// A root that renders only the route and its head takes its place. The
// end-to-end tests render the whole document.
vi.mock(import('../../../../src/app/routes/__root.tsx'), async () => {
  const { Theme } = await import('@radix-ui/themes');
  const { createRootRoute, HeadContent, Outlet } =
    await import('@tanstack/react-router');
  return {
    // eslint-disable-next-line @typescript-eslint/naming-convention -- The stand-in replaces the module's Route, so it has the same name.
    Route: createRootRoute({
      component: () => (
        <Theme>
          <HeadContent />
          <Outlet />
        </Theme>
      ),
    }),
  };
});

// Sigma draws with WebGL, which jsdom lacks, so a stand-in takes its place.
vi.mock(
  '../../../../src/features/people/components/neighborhood-graph.tsx',
  () => ({
    NeighborhoodGraph: () => <p>The graph</p>,
  }),
);

/**
Renders the app's router at `path`, with `options` for React's root.
*/
function renderAt(path: string, options?: RenderOptions): RenderResult {
  globalThis.history.replaceState(undefined, '', path);
  return render(<RouterProvider router={getRouter()} />, options);
}

describe("a person's route", () => {
  it("renders the person's page, titled with their name", async () => {
    renderAt(`/people/${ids.wren}`);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Wren Calloway' }),
    ).toBeInTheDocument();
    expect(document.title).toBe(m.personPageTitle({ name: 'Wren Calloway' }));
  });

  it('shows the error page when the person fails to load', async () => {
    const problem = failWith('unavailable');
    const caught: unknown[] = [];
    renderAt(`/people/${ids.wren}`, {
      // React hands the error that the error page caught to this, instead of
      // logging it to the console.
      onCaughtError: (error) => {
        caught.push(error);
      },
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: m.errorTitle() }),
    ).toBeInTheDocument();
    expect(caught).toStrictEqual([new ApiProblem(problem)]);
    // While in development, the router also warns about the failed match.
    expect(takeConsoleCalls('warn')).toStrictEqual([
      [expect.stringMatching(/^Warning: Error in route match: /v)],
    ]);
  });
});
