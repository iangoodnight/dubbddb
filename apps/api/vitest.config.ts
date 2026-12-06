import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    coverage: {
      // The package's own code: tests and scripts aren't measured, and neither
      // is server.ts, which only reads the environment and starts the app that
      // the tests build.
      exclude: ['src/server.ts'],
      include: ['src/**'],
      reporter: [['text', { skipFull: true }], 'html'],
      // What the tests covered when coverage started, rounded down to a whole
      // percent, so it can't slip. Raise them as the tests cover more.
      thresholds: {
        branches: 91,
        functions: 100,
        lines: 97,
        statements: 97,
      },
    },
    // One Postgres and one Neo4j container serve the whole run. They take a
    // while to start, longer the first time, when Docker pulls the images.
    globalSetup: ['test/global-setup.ts'],
    hookTimeout: 180_000,
    include: ['test/**/*.test.ts'],
    // Tests wait on real databases, which answer slowly while other packages'
    // tests start their own.
    testTimeout: 30_000,
  },
});
