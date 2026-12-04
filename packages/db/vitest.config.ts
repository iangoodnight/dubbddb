import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // One Postgres container serves the whole run. The first start can take a
    // while, because Docker pulls the image.
    globalSetup: ['test/global-setup.ts'],
    hookTimeout: 120_000,
    include: ['test/**/*.test.ts'],
  },
});
