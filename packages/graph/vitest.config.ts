import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      // The package's own code: tests and scripts aren't measured.
      include: ['src/**'],
      reporter: [['text', { skipFull: true }], 'html'],
      // What the tests covered when coverage started, rounded down to a whole
      // percent, so it can't slip. Raise them as the tests cover more.
      thresholds: {
        branches: 83,
        functions: 100,
        lines: 96,
        statements: 96,
      },
    },
    // The test files share one Neo4j and one Postgres, and both clear the
    // graph between tests. Neo4j Community has a single user database, so the
    // files can't each have their own; they run one at a time instead.
    fileParallelism: false,
    // One Neo4j and one Postgres container serve the whole run. They take a
    // while to start, longer the first time, when Docker pulls the images.
    globalSetup: ['test/global-setup.ts'],
    hookTimeout: 180_000,
    include: ['test/**/*.test.ts'],
  },
});
