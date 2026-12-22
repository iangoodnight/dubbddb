import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      // The package's own code: tests, their helpers, and scripts aren't
      // measured. Neither is migrate.ts, which only runs the migrator from the
      // command line, nor the types that kysely-codegen writes.
      exclude: [
        'src/**/__tests__/**',
        'src/migrate.ts',
        'src/schema.ts',
        'src/testing/**',
      ],
      include: ['src/**'],
      reporter: [['text', { skipFull: true }], 'html'],
      // What the tests cover, rounded down to a whole percent, so it can't
      // slip. Raise them as the tests cover more.
      thresholds: {
        branches: 60,
        functions: 87,
        lines: 87,
        statements: 88,
      },
    },
    // A test that asserts nothing while it runs fails, so an expect in a
    // callback that never ran can't pass unnoticed.
    expect: { requireAssertions: true },
    // One Postgres container serves the whole run. The first start can take a
    // while, because Docker pulls the image.
    globalSetup: ['src/testing/global-setup.ts'],
    hookTimeout: 120_000,
    // Tests sit beside what they test: the fixtures and the scripts have
    // their own.
    include: ['{fixtures,scripts,src}/**/__tests__/**/*.test.ts'],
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
