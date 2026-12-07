import handler from '@tanstack/react-start/server-entry';

import { paraglideMiddleware } from '../lib/paraglide/server.js';

// Start's server entry. Paraglide picks each request's locale from its cookie
// and Accept-Language header, and the page renders in that locale.
export default {
  async fetch(request: Request): Promise<Response> {
    return paraglideMiddleware(request, async () => handler.fetch(request));
  },
};
