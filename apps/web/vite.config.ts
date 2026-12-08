import { paraglideVitePlugin } from '@inlang/paraglide-js';
import babel from '@rolldown/plugin-babel';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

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
      // The router, its routes, and the server entry belong to the app layer
      // (ADR 0011).
      router: {
        // The generated route tree names each route's file in its imports, as
        // every relative import in the workspace does.
        addExtensions: true,
        entry: 'app/router',
        generatedRouteTree: 'app/routeTree.gen.ts',
        routesDirectory: 'app/routes',
      },
      server: { entry: 'app/server' },
    }),
    react(),
    // The React Compiler memoizes components and hooks as it builds them.
    babel({ presets: [reactCompilerPreset()] }),
  ],
  server: {
    // The API accepts requests from this origin (CORS_ORIGINS in
    // .env.example).
    port: 5_173,
    strictPort: true,
  },
});
