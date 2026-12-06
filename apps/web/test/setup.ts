import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Testing Library unmounts what each test rendered only when the test runner
// has globals, and Vitest runs without them.
afterEach(cleanup);
