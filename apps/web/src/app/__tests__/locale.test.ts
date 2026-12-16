import { afterEach, describe, expect, it } from 'vitest';

import {
  cookieName,
  customClientStrategies,
  extractLocaleFromRequestAsync,
  setLocale,
  strategy,
} from '../../lib/paraglide/runtime.js';
import {
  readSavedChoiceFromRequests,
  readSavedChoiceInBrowser,
  savedChoice,
  savedLocale,
} from '../locale.ts';

/**
A request for the home page with `headers`.
*/
function requestWith(headers: Record<string, string>): Request {
  return new Request('https://dubbddb.test/', { headers });
}

afterEach(() => {
  document.cookie = `${cookieName}=; max-age=0`;
});

describe('savedLocale', () => {
  it("finds the site's locale among other cookies", () => {
    expect(savedLocale(`theme=dark; ${cookieName}=en-XA; other=1`)).toBe(
      'en-XA',
    );
  });

  it('finds nothing without the cookie', () => {
    expect(savedLocale('theme=dark')).toBeUndefined();
    expect(savedLocale(new Headers().get('cookie'))).toBeUndefined();
    expect(savedLocale(undefined)).toBeUndefined();
  });

  it("ignores a locale that isn't the site's", () => {
    expect(savedLocale(`${cookieName}=fr`)).toBeUndefined();
  });
});

describe('the strategy', () => {
  it("reads a saved choice first, and isn't Paraglide's cookie strategy", () => {
    expect(strategy[0]).toBe(savedChoice);
    expect(strategy).not.toContain('cookie');
  });
});

describe('readSavedChoiceFromRequests', () => {
  it("picks a request's saved choice over its languages", async () => {
    readSavedChoiceFromRequests();
    await expect(
      extractLocaleFromRequestAsync(
        requestWith({ 'accept-language': 'en', cookie: `${cookieName}=en-XA` }),
      ),
    ).resolves.toBe('en-XA');
  });

  it("picks a request's language without a saved choice", async () => {
    readSavedChoiceFromRequests();
    await expect(
      extractLocaleFromRequestAsync(
        requestWith({ 'accept-language': 'en-XA' }),
      ),
    ).resolves.toBe('en-XA');
  });

  it('picks English without either', async () => {
    readSavedChoiceFromRequests();
    await expect(extractLocaleFromRequestAsync(requestWith({}))).resolves.toBe(
      'en',
    );
  });
});

describe('readSavedChoiceInBrowser', () => {
  it('reads the saved choice', () => {
    document.cookie = `${cookieName}=en-XA`;
    readSavedChoiceInBrowser();
    expect(customClientStrategies.get(savedChoice)?.getLocale()).toBe('en-XA');
  });

  it('never saves one, even when Paraglide sets the locale', async () => {
    readSavedChoiceInBrowser();
    await setLocale('en-XA', { reload: false });
    expect(document.cookie).toBe('');
  });
});
