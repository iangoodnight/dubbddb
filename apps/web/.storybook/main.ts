import { defineMain } from '@storybook/react-vite/node';
import path from 'node:path';
import { mergeConfig } from 'vite';

/**
 * The size, in kilobytes, past which Vite warns of a chunk in Storybook's
 * build. Storybook's own chunks, and axe's, reach about 870 kB, past Vite's 500
 * kB, while the stories' own code stays far below.
 */
const chunkSizeWarningLimit = 1_000;

/**
 * The API's address in Storybook: the stand-in the tests use
 * (vitest.config.ts). Nothing in the stories calls the API, and `.test` names
 * no real host.
 */
const apiUrl = 'https://api.dubbddb.test';

export default defineMain({
  addons: [
    '@storybook/addon-a11y',
    '@storybook/addon-docs',
    '@storybook/addon-vitest',
  ],
  core: {
    // The stories build with the Vite settings that run the unit tests, rather
    // than with vite.config.ts, whose TanStack Start plugin builds a server and
    // a client of its own (ADR 0021).
    builder: {
      name: '@storybook/builder-vite',
      options: {
        viteConfigPath: path.join(import.meta.dirname, '../vitest.config.ts'),
      },
    },
    // Storybook sends anonymous usage data unless this is set.
    disableTelemetry: true,
  },
  framework: '@storybook/react-vite',
  // Stories sit beside their components, and the docs pages in MDX beside the
  // code they describe (ADR 0021).
  stories: ['../src/**/*.mdx', '../src/**/*.stories.tsx'],
  // Without Start's plugin, Start's modules would load their server's code in
  // the browser. Stand-ins take their place, as the plugin's build for the
  // browser leaves that code out. The stories' test runs build with these
  // settings too.
  viteFinal: (config) =>
    mergeConfig(config, {
      build: { chunkSizeWarningLimit },
      // The API client checks the environment as it loads (lib/api-client.ts).
      // Storybook's builds carry the API's address rather than read it from a
      // .env, which CI and a fresh checkout don't have, so a build is the same
      // wherever it runs.
      define: { 'import.meta.env.VITE_API_URL': JSON.stringify(apiUrl) },
      resolve: {
        alias: [
          {
            find: /^@tanstack\/react-start$/v,
            replacement: path.join(import.meta.dirname, 'start-stand-in.ts'),
          },
          {
            find: /^@tanstack\/react-start\/server$/v,
            replacement: path.join(
              import.meta.dirname,
              'start-server-stand-in.ts',
            ),
          },
        ],
      },
    }),
});
