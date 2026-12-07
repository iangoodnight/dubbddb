import type { QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { Theme } from '@radix-ui/themes';
import {
  createRootRouteWithContext,
  HeadContent,
  Scripts,
} from '@tanstack/react-router';

import { appearanceScript, useSystemAppearance } from '../appearance.ts';
import { NotFound } from '../not-found.tsx';
import { m } from '../paraglide/messages.js';
import { getLocale, getTextDirection } from '../paraglide/runtime.js';
import stylesheet from '../styles.css?url';

/**
What every route's loader can reach: the query client of the router that
renders it.
*/
interface RouterContext {
  readonly queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  head: () => ({
    links: [
      { href: stylesheet, rel: 'stylesheet' },
      // Three linked nodes in the graph's colors.
      { href: '/favicon.svg', rel: 'icon', type: 'image/svg+xml' },
    ],
    meta: [
      { charSet: 'utf-8' },
      { content: 'width=device-width, initial-scale=1', name: 'viewport' },
      { title: m.siteName() },
    ],
    scripts: [{ children: appearanceScript }],
  }),
  notFoundComponent: NotFound,
  shellComponent: RootDocument,
});

/**
The HTML document around every page, in the reader's locale.
*/
function RootDocument({ children }: { readonly children: ReactNode }) {
  useSystemAppearance();
  return (
    // The appearance script sets a class on this element before React
    // hydrates it, so its classes differ from the server's on purpose.
    <html dir={getTextDirection()} lang={getLocale()} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <Theme accentColor="indigo" grayColor="slate">
          {children}
        </Theme>
        <Scripts />
      </body>
    </html>
  );
}
