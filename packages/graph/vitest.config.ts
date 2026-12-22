import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      // The package's own code: tests, their helpers, and scripts aren't
      // measured.
      exclude: ['src/**/__tests__/**', 'src/testing/**'],
      include: ['src/**'],
      reporter: [['text', { skipFull: true }], 'html'],
      // What the tests cover, rounded down to a whole percent, so it can't
      // slip. Raise them as the tests cover more.
      thresholds: {
        branches: 90,
        functions: 100,
        lines: 97,
        statements: 97,
      },
    },
    // A test that asserts nothing while it runs fails, so an expect in a
    // callback that never ran can't pass unnoticed.
    expect: { requireAssertions: true },
    // The test files share one Neo4j and one Postgres, and both clear the
    // graph between tests. Neo4j Community has a single user database, so the
    // files can't each have their own; they run one at a time instead.
    fileParallelism: false,
    // One Neo4j and one Postgres container serve the whole run. They take a
    // while to start, longer the first time, when Docker pulls the images.
    globalSetup: ['src/testing/global-setup.ts'],
    hookTimeout: 180_000,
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
    // takes what it wrote and asserts it.
    setupFiles: ['@dubbddb/testing/console'],
    // Tests wait on real databases, which answer slowly while other packages'
    // tests start their own.
    testTimeout: 30_000,
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
