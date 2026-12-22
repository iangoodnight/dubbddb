import { QueryClient } from '@tanstack/react-query';
import { createRouter } from '@tanstack/react-router';
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query';

import { ErrorPage } from '../components/error-page.tsx';

import { routeTree } from './routeTree.gen.ts';

/**
 * How long, in milliseconds, fetched data stays fresh. Data that a page
 * rendered with on the server is still fresh when the page hydrates, so the
 * browser doesn't fetch it again.
 */
const queryStaleTime = 30_000;

/** The router that `getRouter` makes, registered below for its types. */
export type AppRouter = ReturnType<typeof createAppRouter>;

/**
 * Creates the router, with a query client of its own. Start creates a router
 * for each request it renders on the server, so one reader's data never renders
 * into another reader's page.
 */
export function getRouter(): AppRouter {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: queryStaleTime } },
  });
  const router = createAppRouter(queryClient);
  setupRouterSsrQueryIntegration({ queryClient, router });
  return router;
}

function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    context: { queryClient },
    // Every route shows the same error page, which reports unexpected errors.
    defaultErrorComponent: ErrorPage,
    // Links start loading their route's data when the pointer rests on them.
    defaultPreload: 'intent',
    // Query, not the router, decides whether preloaded data is still fresh.
    defaultPreloadStaleTime: 0,
    routeTree,
    scrollRestoration: true,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    readonly router: AppRouter;
  }
}
