import type { App } from './app.ts';

/**
 * Lets the app close soon after its last answer, whatever its clients do with
 * their connections. When the server starts to close, Node closes the
 * connections that are idle, then waits for the others, and one that its client
 * keeps open after the answer would hold the app up. So each answer sent from
 * then on says `Connection: close`, and ends its connection (RFC 9112, section
 * 9.6).
 *
 * A request whose client stops partway through it never gets an answer. So
 * `limit` milliseconds after the app starts to close, it closes every
 * connection that is still open, and logs a warning. Without a limit, it waits
 * for them all.
 */
export function applyClosing(app: App, limit?: number): void {
  let isClosing = false;
  app.addHook('preClose', (done) => {
    isClosing = true;
    if (limit !== undefined) {
      const timer = setTimeout(() => {
        app.log.warn(
          { finishWithin: limit },
          'Closing the connections that are still open.',
        );
        app.server.closeAllConnections();
      }, limit);
      app.server.once('close', () => {
        clearTimeout(timer);
      });
    }
    done();
  });
  // Node 27 will do this by itself, so the hook can go once the API runs on it.
  app.addHook('onSend', async (_request, reply, payload) => {
    if (isClosing) {
      reply.header('connection', 'close');
    }
    return payload;
  });
}
