import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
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
