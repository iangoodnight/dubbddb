import { HttpStatus } from '@dubbddb/contracts';
import { describe, expect, it } from 'vitest';

import { m } from '../../lib/paraglide/messages.js';
import { getTextDirection, locales } from '../../lib/paraglide/runtime.js';
import { serverErrorPage } from '../server-error-page.ts';

describe('serverErrorPage', () => {
  it.each(locales)('says in %s what went wrong', async (locale) => {
    const response = serverErrorPage(locale);
    expect(response.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(response.headers.get('content-type')).toBe(
      'text/html; charset=utf-8',
    );
    const page = new DOMParser().parseFromString(
      await response.text(),
      'text/html',
    );
    expect(page.documentElement.lang).toBe(locale);
    expect(page.documentElement.dir).toBe(getTextDirection(locale));
    expect(page.title).toBe(m.errorTitle({}, { locale }));
    expect(
      Array.from(page.querySelector('main')?.children ?? [], (element) => [
        element.localName,
        element.textContent,
      ]),
    ).toStrictEqual([
      ['h1', m.errorTitle({}, { locale })],
      ['p', m.problemUnexpected({}, { locale })],
      ['p', m.notFoundHomeLink({}, { locale })],
    ]);
    expect(page.querySelector('a')?.getAttribute('href')).toBe('/');
  });

  // The uptime check looks for the name on the home page.
  it.each(locales)("leaves the site's name out in %s", async (locale) => {
    await expect(serverErrorPage(locale).text()).resolves.not.toMatch(
      /dubbddb/iv,
    );
  });
});
