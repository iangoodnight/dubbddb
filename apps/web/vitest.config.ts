import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// The tests render components on their own, without Start's server and client
// builds, so this config leaves out the plugins in vite.config.ts except
// React's.
export default defineConfig({
  plugins: [react()],
  test: {
    coverage: {
      // Generated code isn't measured: Paraglide compiles the messages, and the
      // router plugin writes the route tree, whose components are measured on
      // their own. Neither is server.ts, which only hands each request to
      // Start inside Paraglide's middleware, nor the graph that Sigma draws
      // with WebGL, which jsdom lacks; the end-to-end test draws it.
      exclude: [
        'src/paraglide/**',
        'src/people/neighborhood-graph.tsx',
        'src/routeTree.gen.ts',
        'src/server.ts',
      ],
      include: ['src/**'],
      reporter: [['text', { skipFull: true }], 'html'],
      // What the tests cover, rounded down to a whole percent, so it can't
      // slip. The document in routes/__root.tsx and the route in
      // routes/people/$id.tsx render only as parts of a whole page, which
      // these tests don't render.
      thresholds: {
        branches: 94,
        functions: 92,
        lines: 94,
        statements: 94,
      },
    },
    // The tests stub fetch, so nothing calls this address.
    env: { VITE_API_URL: 'https://api.dubbddb.test' },
    environment: 'jsdom',
    include: ['test/**/*.test.{ts,tsx}'],
    setupFiles: ['test/setup.ts'],
  },
});
