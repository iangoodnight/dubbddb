import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The tests render components on their own, without Start's server and client
// builds, so this config leaves out the plugins in vite.config.ts except
// React's.
export default defineConfig({
  plugins: [react()],
  test: {
    coverage: {
      // The router plugin writes the route tree, and the components it lists
      // are measured on their own.
      exclude: ['src/routeTree.gen.ts'],
      include: ['src/**'],
      reporter: [['text', { skipFull: true }], 'html'],
      // What the tests covered when coverage started, rounded down to a whole
      // percent, so it can't slip. The document in routes/__root.tsx renders
      // only as part of a whole page, which these tests don't render.
      thresholds: {
        branches: 100,
        functions: 77,
        lines: 85,
        statements: 85,
      },
    },
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
  },
});
