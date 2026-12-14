import { Theme } from '@radix-ui/themes';
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { render, type RenderResult } from '@testing-library/react';

/**
Renders `page` inside a router and a theme, as the app renders its pages, so
its links and Radix Themes components work. Find what it renders with the
`findBy` queries, since the router renders once it has loaded.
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
