import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import type { RenderResult } from '@testing-library/react';
import { render } from '@testing-library/react';

import { Theme } from '../components/ui/theme.ts';

/**
 * Renders `page` inside a router and a theme, as the app renders its pages, so
 * its links and Radix Themes components work. Find what it renders with the
 * `findBy` queries, since the router renders once it has loaded.
 */
export function renderPage(page: React.JSX.Element): RenderResult {
  const router = createRouter({
    history: createMemoryHistory(),
    routeTree: createRootRoute({
      component: () => <Theme>{page}</Theme>,
    }),
  });
  return render(<RouterProvider router={router} />);
}
