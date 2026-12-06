import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

import { overwriteGetLocale } from '../src/paraglide/runtime.js';

// The tests run in the pseudo-locale (ADR 0006). A test that finds text by its
// message passes only when the component renders that message, not text
// written into the component.
overwriteGetLocale(() => 'en-XA');

// Testing Library unmounts what each test rendered only when the test runner
// has globals, and Vitest runs without them.
afterEach(cleanup);
