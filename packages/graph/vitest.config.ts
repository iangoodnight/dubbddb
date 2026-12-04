import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // One Neo4j container serves the whole run. It takes a while to start,
    // longer the first time, when Docker pulls the image.
    globalSetup: ['test/global-setup.ts'],
    hookTimeout: 180_000,
    include: ['test/**/*.test.ts'],
  },
});
