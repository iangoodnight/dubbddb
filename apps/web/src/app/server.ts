import handler from '@tanstack/react-start/server-entry';

import { readServerEnvironment } from '../config/server-environment.ts';
import { paraglideMiddleware } from '../lib/paraglide/server.js';
import { bareDomainRedirect, withNoindex } from './server-responses.ts';

const { noindex } = readServerEnvironment();

// Start's server entry. A request for www.dubbddb.com goes to dubbddb.com.
// Otherwise Paraglide picks the request's locale from its cookie and
// Accept-Language header, and the page renders in that locale. srvx serves the
// browser's files before a request reaches this, so `noindex` marks the pages,
// not the scripts and styles.
export default {
  async fetch(request: Request): Promise<Response> {
    const response =
      bareDomainRedirect(request) ??
      (await paraglideMiddleware(request, async () => handler.fetch(request)));
    return noindex ? withNoindex(response) : response;
  },
};
