import type { FastifyReply, FastifyRequest } from 'fastify';
import { timingSafeEqual } from 'node:crypto';

import { cookieOf, headersOf, isWrite } from './access.ts';
import type { App } from './app.ts';
import type { Auth } from './lib/auth/auth.ts';
import { sendProblem } from './problems.ts';

declare module 'fastify' {
  interface FastifyContextConfig {
    /**
     * `false` for a write that a page posts as a form, which can't send the
     * CSRF token. Something else has to protect the route (ADR 0028).
     */
    readonly csrfToken?: false;
  }
}

/** The header that carries a session's CSRF token, to a page and back. */
export const csrfTokenHeader = 'X-CSRF-Token';

/**
 * Refuses a write that brings a session without that session's CSRF token,
 * which only the web app's pages can read (ADR 0028). Unless `X-CSRF-Token`
 * holds the token, the answer is `403 forbidden`. A write without the session
 * cookie passes, and so does one to a route whose config sets `csrfToken` to
 * `false`. An app without accounts has no sessions to check.
 */
export function applyCsrfCheck(app: App, auth: Auth | undefined): void {
  if (auth === undefined) {
    return;
  }
  app.addHook('onRequest', async (request, reply) => {
    const isExempt = !(request.routeOptions.config.csrfToken ?? true);
    if (isExempt || !isWrite(request.method)) {
      return undefined;
    }
    const token = csrfTokenOf(request, auth);
    const sent = headersOf(request).get(csrfTokenHeader) ?? '';
    return token === undefined || isSame(sent, token)
      ? undefined
      : await sendProblem(
          reply,
          'forbidden',
          `A write that brings a session needs its CSRF token in ${csrfTokenHeader}. GET /auth/get-session sends it.`,
        );
  });
}

/**
 * Adds the CSRF token of the session that `reply`'s request brings, if it
 * brings one. It goes even to a browser whose session has ended, which needs it
 * to sign in again.
 */
export function sendCsrfToken(reply: FastifyReply, auth: Auth): void {
  const token = csrfTokenOf(reply.request, auth);
  if (token !== undefined) {
    reply.header(csrfTokenHeader, token);
  }
}

/** The CSRF token of the session that `request` brings, if it brings one. */
function csrfTokenOf(request: FastifyRequest, auth: Auth): string | undefined {
  const sessionCookie = cookieOf(request, auth.cookieName);
  return sessionCookie === undefined
    ? undefined
    : auth.csrfToken(sessionCookie);
}

/**
 * Whether `sent` is `token`, in a time that says nothing of how much of it is
 * right. How long a token is, is no secret.
 */
function isSame(sent: string, token: string): boolean {
  const sentBytes = Buffer.from(sent);
  const tokenBytes = Buffer.from(token);
  return (
    sentBytes.length === tokenBytes.length &&
    timingSafeEqual(sentBytes, tokenBytes)
  );
}
