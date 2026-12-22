import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      // The package's own code: tests, their helpers, and scripts aren't
      // measured.
      exclude: ['src/**/__tests__/**', 'src/testing/**'],
      include: ['src/**'],
      reporter: [['text', { skipFull: true }], 'html'],
      // What the tests covered when coverage started, rounded down to a whole
      // percent, so it can't slip. Raise them as the tests cover more.
      thresholds: {
        branches: 50,
        functions: 33,
        lines: 70,
        statements: 70,
      },
    },
    // A test that asserts nothing while it runs fails, so an expect in a
    // callback that never ran can't pass unnoticed.
    expect: { requireAssertions: true },
    include: ['src/**/__tests__/**/*.test.ts'],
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
    // takes what it wrote and asserts it (src/console.ts).
    setupFiles: ['src/console.ts'],
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
