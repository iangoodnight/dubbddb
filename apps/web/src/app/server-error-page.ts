import { HttpStatus } from '@dubbddb/contracts';

import { m } from '../lib/paraglide/messages.js';
import type { Locale } from '../lib/paraglide/runtime.js';
import { getTextDirection } from '../lib/paraglide/runtime.js';

// The usual error page's sizes and colors, in light and in dark mode. The colors
// are copied from slate and indigo, the theme's scales (styles/global.css), so
// that the page needs nothing but itself. A browser without light-dark() uses
// its own colors for each mode.
const styles = `
:root {
  background: light-dark(#fff, #111113);
  color: light-dark(#1c2024, #edeef0);
  color-scheme: light dark;
}
body {
  font: 1.125rem/1.45 system-ui, sans-serif;
  margin: 0 auto;
  max-width: 43rem;
  padding: 4rem 1rem;
}
h1 {
  font-size: 2.1875rem;
  letter-spacing: -0.01em;
  line-height: 1.15;
  margin: 0;
}
p {
  color: light-dark(#60646c, #b0b4ba);
  margin: 0.75rem 0 0;
}
a {
  color: light-dark(#3a5bc7, #9eb1ff);
}
`;

/**
 * The page that a reader gets when the web server can't render one: a `500`
 * that says, in `locale`, what the usual error page says of an unexpected error
 * (`components/error-page.tsx`). React, the router, or the root document may be
 * what failed, so it's written as text and needs none of them. It leaves out
 * the site's name, which the uptime check looks for on the home page, so that
 * the check fails while readers get this page there (ADR 0020).
 */
export function serverErrorPage(locale: Locale): Response {
  const title = m.errorTitle({}, { locale });
  // The messages go in as they are. The tests read each one back from the page,
  // in every locale, so one that HTML would take for markup fails them.
  const html = `<!doctype html>
<html dir="${getTextDirection(locale)}" lang="${locale}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title}</title>
    <link rel="icon" href="/favicon.svg" type="image/svg+xml">
    <style>${styles}</style>
  </head>
  <body>
    <main>
      <h1>${title}</h1>
      <p>${m.problemUnexpected({}, { locale })}</p>
      <p><a href="/">${m.notFoundHomeLink({}, { locale })}</a></p>
    </main>
  </body>
</html>
`;
  return new Response(html, {
    headers: { 'content-type': 'text/html; charset=utf-8' },
    status: HttpStatus.INTERNAL_SERVER_ERROR,
  });
}
