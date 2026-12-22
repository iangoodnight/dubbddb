import '@testing-library/jest-dom/vitest';

import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';

import { overwriteGetLocale } from '../lib/paraglide/runtime.js';

import { api, requests } from './api-mock.ts';

declare global {
  /**
   * The JSDOM instance of Vitest's jsdom environment. jsdom ships no types, so
   * this declares only the part of its virtual console that the setup uses.
   */
  const jsdom: {
    readonly virtualConsole: {
      on: (event: 'jsdomError', listener: (error: Error) => void) => void;
      removeAllListeners: (event: 'jsdomError') => void;
    };
  };
}

// jsdom reports what it can't do, such as a method it doesn't implement,
// straight to the terminal, past the console that the tests check. Sent to
// console.error instead, a report fails the test, as other output does.
jsdom.virtualConsole.removeAllListeners('jsdomError');
jsdom.virtualConsole.on('jsdomError', (error) => {
  // eslint-disable-next-line no-console -- jsdom's report goes to the console check, which fails the test.
  console.error(error);
});

// The tests run in the pseudo-locale (ADR 0006). A test that finds text by its
// message passes only when the component renders that message, not text
// written into the component.
overwriteGetLocale(() => 'en-XA');

// The mock API answers the web app's requests, and a request it has no
// answer for fails the test.
beforeAll(() => {
  api.listen({ onUnhandledFrame: 'error' });
});

// The router scrolls to the top of the page after each navigation, and jsdom,
// which has no layout, can't scroll. A scrollTo that does nothing takes its
// place; Chromium runs the real one in the end-to-end tests.
beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn());
});

afterEach(() => {
  // Testing Library unmounts what each test rendered only when the test
  // runner has globals, and Vitest runs without them.
  cleanup();
  api.resetHandlers();
  requests.length = 0;
});

afterAll(() => {
  api.close();
});
