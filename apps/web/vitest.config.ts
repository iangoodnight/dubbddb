import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The tests render components on their own, without Start's server and client
// builds, so this config leaves out the plugins in vite.config.ts except
// React's.
export default defineConfig({
  plugins: [react()],
  test: {
    coverage: {
      // Tests and their helpers aren't measured, and neither is generated
      // code: Paraglide compiles the messages, and the router plugin writes the
      // route tree, whose components are measured on their own. Neither are
      // the entries, client.tsx and server.ts, which start monitoring and hand
      // each page to Start, nor the component that draws graphs with Sigma in
      // WebGL, which jsdom lacks; the end-to-end test draws it.
      exclude: [
        'src/**/__tests__/**',
        'src/app/routeTree.gen.ts',
        'src/app/client.tsx',
        'src/app/server.ts',
        'src/lib/graph-drawing/graph-drawing.tsx',
        'src/lib/paraglide/**',
        'src/testing/**',
      ],
      include: ['src/**'],
      reporter: [['text', { skipFull: true }], 'html'],
      // What the tests cover, rounded down to a whole percent, so it can't
      // slip. Two parts go untested here: the document in
      // app/routes/__root.tsx, which only the end-to-end tests render as a
      // whole page, and the guard in NameList for a list that Intl formats
      // with more names than it was given.
      thresholds: {
        branches: 97,
        functions: 97,
        lines: 97,
        statements: 97,
      },
    },
    // The tests stub fetch, so nothing calls this address.
    env: { VITE_API_URL: 'https://api.dubbddb.test' },
    environment: 'jsdom',
    // Tests sit beside what they test: the scripts have their own.
    include: ['{scripts,src}/**/__tests__/**/*.test.{ts,tsx}'],
    // Each test starts from the same state, whatever ran before it: before
    // every test, Vitest resets mocks and restores spies, and puts back
    // stubbed environment variables and globals (unstubEnvs and
    // unstubGlobals, below).
    mockReset: true,
    restoreMocks: true,
    // Files, and the tests in each, run in a random order, so a test that
    // depends on what another left behind fails. A run prints its seed, and
    // --sequence.seed=<seed> replays it.
    sequence: { shuffle: { files: true, tests: true } },
    // A test that writes to console.error or console.warn fails, unless it
    // takes what it wrote and asserts it. That check comes first, so it runs
    // after the cleanup in the app's own setup.
    setupFiles: ['@dubbddb/testing/console', 'src/testing/setup.ts'],
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
