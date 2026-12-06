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
        branches: 50,
        functions: 33,
        lines: 70,
        statements: 70,
      },
    },
    include: ['test/**/*.test.ts'],
  },
});
