import handler from '@tanstack/react-start/server-entry';

import { parseEnvironment } from '../config/environment.ts';
import { readServerEnvironment } from '../config/server-environment.ts';
import { monitorServer, reportServerError } from '../lib/monitoring/server.ts';
import { paraglideMiddleware } from '../lib/paraglide/server.js';

import { readSavedChoiceFromRequests } from './locale.ts';
import { bareDomainRedirect, withNoindex } from './server-responses.ts';

const { noindex } = readServerEnvironment();
monitorServer(parseEnvironment(import.meta.env).monitoring);
readSavedChoiceFromRequests();

/**
 * Renders the page for `request`. Paraglide picks its locale from the request's
 * saved choice, in its cookie, then its Accept-Language header. An error that
 * escapes Start's own handling goes to Sentry, and srvx then answers with a
 * 500.
 */
async function render(request: Request): Promise<Response> {
  try {
    return await paraglideMiddleware(
      request,
      async () => await handler.fetch(request),
    );
  } catch (error) {
    reportServerError(error);
    throw error;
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
