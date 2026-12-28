import { eventLoopUtilization } from 'node:perf_hooks';

import type { App } from './app.ts';
import { retryAfterSeconds, sendProblem } from './problems.ts';

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * `false` for a route that the API answers even while it sheds load, as it
     * does the health check (ADR 0027).
     */
    readonly loadShedding?: false;
  }
}

/**
 * Sheds load while the event loop is behind. Once the loop has gone `limit`
 * milliseconds without catching up, every request gets `503 unavailable`, until
 * the loop has a moment with nothing to run (ADR 0027). A route whose config
 * sets `loadShedding` to `false` is exempt. Without a limit, the API never
 * sheds load.
 */
export function applyLoadShedding(app: App, limit = Infinity): void {
  const behindFor = watchEventLoop();
  app.addHook('onRequest', async (request, reply) => {
    const isExempt = !(request.routeOptions.config.loadShedding ?? true);
    if (isExempt || behindFor() <= limit) {
      return undefined;
    }
    reply.header('retry-after', String(retryAfterSeconds));
    return await sendProblem(
      reply,
      'unavailable',
      'The API is overloaded. Retry after the time in Retry-After.',
    );
  });
}

/**
 * Returns a function that says how long the event loop has gone without
 * catching up, in milliseconds. Node adds to a loop's idle time only when the
 * loop finds nothing to run, so while that total stands still, the loop has been
 * busy. The first call starts the count, which leaves out the work of starting
 * the app.
 */
function watchEventLoop(): () => number {
  let lastIdle = -1;
  let caughtUpAt = 0;
  return () => {
    const { idle } = eventLoopUtilization();
    const now = performance.now();
    if (idle > lastIdle) {
      lastIdle = idle;
      caughtUpAt = now;
    }
    return now - caughtUpAt;
  };
}
