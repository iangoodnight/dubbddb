import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // One Postgres and one Neo4j container serve the whole run. They take a
    // while to start, longer the first time, when Docker pulls the images.
    globalSetup: ['test/global-setup.ts'],
    hookTimeout: 180_000,
    include: ['test/**/*.test.ts'],
  },
});
