import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';
import react from '@vitejs/plugin-react';
import { playwright } from '@vitest/browser-playwright';
import path from 'node:path';
import type { TestProjectInlineConfiguration } from 'vitest/config';
import { defineConfig } from 'vitest/config';

import type { StoryMode } from './.storybook/modes.ts';
import { modeName, storyModes } from './.storybook/modes.ts';

/**
 * A project that runs every story as a test in Chromium (ADR 0021), with the
 * toolbar set to `mode`'s locale and theme. Storybook's plugin turns each story
 * into a test, which fails on an error while it renders, a failed play
 * function, or a violation that axe finds.
 */
function storyProject(mode: StoryMode): TestProjectInlineConfiguration {
  const { locale, theme } = mode;
  return {
    extends: true,
    // Vite looks for the stories' dependencies before the first test runs,
    // every time, rather than trust what it found for an earlier run. One it
    // finds later, as a test imports it, reloads the page mid-test.
    optimizeDeps: {
      entries: ['.storybook/preview.tsx', 'src/**/*.stories.tsx'],
      force: true,
    },
    plugins: [
      storybookTest({
        configDir: path.join(import.meta.dirname, '.storybook'),
        initialGlobals: { locale, theme },
      }),
    ],
    test: {
      browser: {
        enabled: true,
        headless: true,
        instances: [{ browser: 'chromium' }],
        // Playwright's headless shell, the build that its version pins, which
        // `pnpm browser:install` downloads, rather than the Chrome installed
        // on the machine (ADR 0026).
        provider: playwright(),
      },
      name: `stories (${modeName(mode)})`,
      // The console check runs in the browser too.
      setupFiles: ['@dubbddb/testing/console'],
    },
  };
}

// The unit tests render components on their own, without Start's server and
// client builds, so this config leaves out the plugins in vite.config.ts except
// React's. Storybook builds the stories with it too (.storybook/main.ts).
export default defineConfig({
  plugins: [react()],
  test: {
    // `pnpm test` measures what the unit tests cover. The stories' runs count
    // for nothing here (ADR 0021).
    coverage: {
      // Tests, stories, and their helpers aren't measured, and neither is
      // generated code: Paraglide compiles the messages, and the router plugin
      // writes the route tree, whose components are measured on their own.
      // Neither are the entries, client.tsx and server.ts, which start
      // monitoring and hand each page to Start, nor the component that draws
      // graphs with Sigma in WebGL, which jsdom lacks; the end-to-end test
      // draws it.
      exclude: [
        'src/**/__tests__/**',
        'src/**/*.stories.tsx',
        'src/app/routeTree.gen.ts',
        'src/app/client.tsx',
        'src/app/server.ts',
        'src/lib/graph-drawing/graph-drawing.tsx',
        'src/lib/paraglide/**',
        'src/testing/**',
      ],
      include: ['src/**'],
      reporter: [['text', { skipFull: true }], 'html'],
      // What the tests cover, rounded down to a whole percent, so it can't
      // slip. Two parts go untested here: the document in
      // app/routes/__root.tsx, which only the end-to-end tests render as a
      // whole page, and the guard in NameList for a list that Intl formats
      // with more names than it was given.
      thresholds: {
        branches: 97,
        functions: 97,
        lines: 97,
        statements: 97,
      },
    },
    // The tests stub fetch, so nothing calls this address.
    env: { VITE_API_URL: 'https://api.dubbddb.test' },
    // Each test starts from the same state, whatever ran before it: before
    // every test, Vitest resets mocks and restores spies, and puts back
    // stubbed environment variables and globals (unstubEnvs and
    // unstubGlobals, below).
    mockReset: true,
    projects: [
      {
        extends: true,
        test: {
          environment: 'jsdom',
          // A test that asserts nothing while it runs fails, so an expect in a
          // callback that never ran can't pass unnoticed. The stories, which
          // render without asserting, don't take it.
          expect: { requireAssertions: true },
          // Tests sit beside what they test: the scripts have their own.
          include: ['{scripts,src}/**/__tests__/**/*.test.{ts,tsx}'],
          name: 'unit',
          // A test that writes to console.error or console.warn fails, unless
          // it takes what it wrote and asserts it. That check comes first, so
          // it runs after the cleanup in the app's own setup.
          setupFiles: ['@dubbddb/testing/console', 'src/testing/setup.ts'],
        },
      },
      // Each story runs once in each of the stories' modes
      // (.storybook/modes.ts): in light mode and English, and in dark mode and
      // the pseudo-locale.
      ...storyModes.map((mode) => storyProject(mode)),
    ],
    restoreMocks: true,
    // Files, and the tests in each, run in a random order, so a test that
    // depends on what another left behind fails. A run prints its seed, and
    // --sequence.seed=<seed> replays it.
    sequence: { shuffle: { files: true, tests: true } },
    unstubEnvs: true,
    unstubGlobals: true,
  },
});
