import type { QueryClient } from '@tanstack/react-query';
import {
  createRootRouteWithContext,
  HeadContent,
  Scripts,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';

import { NotFound } from '../../components/not-found.tsx';
import { SiteFooter } from '../../components/site-footer.tsx';
import { Theme } from '../../components/ui/theme.ts';
import { m } from '../../lib/paraglide/messages.js';
import { getLocale, getTextDirection } from '../../lib/paraglide/runtime.js';
import stylesheet from '../../styles/global.css?url';
import { appearanceScript, useSystemAppearance } from '../appearance.ts';

/**
 * What every route's loader can reach: the query client of the router that
 * renders it.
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
 * The HTML document around every page, in the reader's locale, with the site's
 * footer under the page.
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
          <SiteFooter />
        </Theme>
        <Scripts />
      </body>
    </html>
  );
}
