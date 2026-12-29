import { paraglideVitePlugin } from '@inlang/paraglide-js';
import babel from '@rolldown/plugin-babel';
import { sentryTanstackStart } from '@sentry/tanstackstart-react/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/**
 * Sentry's plugin uploads the build's source maps for its release, then deletes
 * them, so they're never served (ADR 0020). It runs only in CI's deploys, which
 * pass the token, the organization, the project, and the release.
 */
function sentrySourceMaps() {
  const authToken = setting('SENTRY_AUTH_TOKEN');
  const org = setting('SENTRY_ORG');
  const project = setting('SENTRY_PROJECT');
  const release = setting('VITE_SENTRY_RELEASE');
  if (
    authToken === undefined ||
    org === undefined ||
    project === undefined ||
    release === undefined
  ) {
    return [];
  }
  return sentryTanstackStart({
    authToken,
    // Errors only: no instrumentation for tracing.
    autoInstrument: false,
    buildTimeInstrumentation: false,
    // A failed upload costs readable stack traces for one release, not the
    // deploy: the build goes on, and the maps are deleted all the same.
    errorHandler: (error) => {
      process.stderr.write(
        `Sentry's source-map upload failed: ${error.message}\n`,
      );
    },
    org,
    project,
    // The app passes the release to Sentry itself, from VITE_SENTRY_RELEASE.
    release: { inject: false, name: release },
    sourcemaps: { delete: true },
    telemetry: false,
  });
}

/** The environment variable `name`, unless it's unset or empty. */
function setting(name: string): string | undefined {
  const value = process.env[name];
  return value === '' ? undefined : value;
}

export default defineConfig({
  build: {
    // Vite's default target includes browsers without every ES2024 feature,
    // such as the RegExp v flag in the shared contracts.
    target: 'es2024',
  },
  // The repository's .env, which the API and the local stack read too.
  envDir: '../..',
  plugins: [
    // Compiles the messages as project.inlang/paraglide.config.ts says.
    paraglideVitePlugin({ project: './project.inlang' }),
    tanstackStart({
      client: { entry: 'app/client' },
      // The router, its routes, and Start's entries belong to the app layer
      // (ADR 0011).
      router: {
        // The generated route tree names each route's file in its imports, as
        // every relative import in the workspace does.
        addExtensions: true,
        entry: 'app/router',
        generatedRouteTree: 'app/routeTree.gen.ts',
        // Tests sit in __tests__ folders beside the routes (ADR 0018). The
        // router reads every file in the routes directory as a route, and
        // warns on every build that a test exports none.
        routeFileIgnorePattern: '__tests__',
        routesDirectory: 'app/routes',
      },
      server: { entry: 'app/server' },
      start: { entry: 'app/start' },
    }),
    react(),
    // The React Compiler memoizes components and hooks as it builds them.
    babel({ presets: [reactCompilerPreset()] }),
    ...sentrySourceMaps(),
  ],
  server: {
    // The API accepts requests from this origin (CORS_ORIGINS in
    // .env.example).
    port: 5_173,
    strictPort: true,
  },
});
