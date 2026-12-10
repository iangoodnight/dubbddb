import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, vi } from 'vitest';

import { overwriteGetLocale } from '../../src/lib/paraglide/runtime.js';
import { api, requests } from './api-mock.ts';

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
// place; Chrome runs the real one in the end-to-end tests.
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
