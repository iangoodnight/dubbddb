import type { Locale } from '../lib/paraglide/runtime.js';
import {
  cookieName,
  defineCustomClientStrategy,
  defineCustomServerStrategy,
  isLocale,
} from '../lib/paraglide/runtime.js';

/**
 * The strategy that reads a reader's saved choice of locale (ADR 0006). Its
 * name comes first in the strategy that project.inlang/paraglide.config.ts
 * gives Paraglide.
 */
export const savedChoice = 'custom-savedChoice';

/**
 * Lets the server read a reader's saved choice of locale from each request's
 * cookie.
 */
export function readSavedChoiceFromRequests(): void {
  defineCustomServerStrategy(savedChoice, {
    // Without the header, the request has no cookies to list.
    getLocale: (request) => savedLocale(request?.headers.get('cookie') ?? ''),
  });
}

/**
 * Lets the browser read a reader's saved choice of locale from its cookie, read
 * once as the page starts, and never write one. Paraglide's own cookie strategy
 * saves the locale it settles on at a reader's first visit, which gives every
 * reader a cookie that holds no more than their browser's language. Nothing on
 * the site saves a choice yet; a developer can, to see the pseudo-locale (the
 * local development recipe).
 */
export function readSavedChoiceInBrowser(): void {
  const saved = savedLocale(document.cookie);
  defineCustomClientStrategy(savedChoice, {
    getLocale: () => saved,
    setLocale: () => {
      // A locale is saved only when a reader chooses one, never by Paraglide.
    },
  });
}

/**
 * The locale saved in `cookies`, as a Cookie header or `document.cookie` lists
 * them, if it is one of the site's.
 */
export function savedLocale(cookies: string): Locale | undefined {
  const saved = cookies
    .split(';')
    .map((cookie) => cookie.trim().split('='))
    .find(([name]) => name === cookieName)?.[1];
  return isLocale(saved) ? saved : undefined;
}
