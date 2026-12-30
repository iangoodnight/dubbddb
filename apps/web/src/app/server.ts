import {
  createStartHandler,
  defaultStreamHandler,
} from '@tanstack/react-start/server';

import { parseEnvironment } from '../config/environment.ts';
import { readServerEnvironment } from '../config/server-environment.ts';
import { monitorServer, reportServerError } from '../lib/monitoring/server.ts';
import { extractLocaleFromRequestAsync } from '../lib/paraglide/runtime.js';
import { paraglideMiddleware } from '../lib/paraglide/server.js';

import { readSavedChoiceFromRequests } from './locale.ts';
import { serverErrorPage } from './server-error-page.ts';
import { bareDomainRedirect, withNoindex } from './server-responses.ts';

const { noindex } = readServerEnvironment();
monitorServer(parseEnvironment(import.meta.env).monitoring);
readSavedChoiceFromRequests();

// Start's handler, which throws the errors that Start has no answer for. The
// entry that `@tanstack/react-start/server-entry` exports wraps it in a catch
// that answers them with JSON, so they would never reach the one below.
const startHandler = createStartHandler(defaultStreamHandler);

/**
 * Renders the page for `request`. Paraglide picks its locale from the request's
 * saved choice, in its cookie, then its Accept-Language header. An error that
 * escapes Start's own handling goes to Sentry and to the server's log, and the
 * reader gets a page made without Start, the router, or React. Start also
 * throws when the reader leaves before the page is ready, which is no fault of
 * the app's, so that isn't reported.
 */
async function render(request: Request): Promise<Response> {
  try {
    return await paraglideMiddleware(
      request,
      async () => await startHandler(request),
    );
  } catch (error) {
    if (request.signal.aborted) {
      throw error;
    }
    reportServerError(error);
    // Thrown on in development, the error shows in Vite's overlay.
    if (import.meta.env.DEV) {
      throw error;
    }
    // eslint-disable-next-line no-console -- srvx logs only an error that's thrown on to it, and the server's log needs this one too.
    console.error(error);
    return serverErrorPage(await extractLocaleFromRequestAsync(request));
  }
}

// Start's server entry. A request for www.dubbddb.com goes to dubbddb.com, and
// every other request renders its page. srvx serves the browser's files before
// a request reaches this, so `noindex` marks the pages, not the scripts and
// styles.
export default {
  /** Answers a request with a redirect to the bare domain, or with its page. */
  async fetch(request: Request): Promise<Response> {
    const response = bareDomainRedirect(request) ?? (await render(request));
    return noindex ? withNoindex(response) : response;
  },
};
