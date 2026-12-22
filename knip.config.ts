import type { KnipConfiguration } from 'knip';

/**
 * knip reads the workspace from its entry points and fails on a file that
 * nothing loads, an export that no other module imports, a dependency that a
 * manifest declares and its code never imports, a package that the code
 * imports without declaring it, and an import cycle. Its plugins find most
 * entry points in the tools' own configs; the rest are declared here, each
 * with its reason.
 */
export default {
  // TanStack Router writes the route tree, whose exported types nothing
  // imports. ESLint and Prettier skip the file as well.
  ignoreIssues: {
    'apps/web/src/app/routeTree.gen.ts': ['exports', 'types'],
  },
  // The workspace's packages are its own, so a subpath export that nothing
  // imports is unused too.
  includeSubpathExports: true,
  // knip looks for import cycles only when run with --cycles, and reports them
  // as warnings unless this makes them errors. The `knip` script runs it twice:
  // once for everything else, then with --cycles.
  rules: { cycles: 'error' },
  // An entry below that matches no file, or an exception that knip no longer
  // needs, fails the check, so each one stays needed.
  treatConfigHintsAsErrors: true,
  workspaces: {
    'apps/api': {
      // Run by hand on an API machine, to rehearse error reports
      // (docs/recipes/production.md).
      entry: ['scripts/report-test-error.ts'],
    },
    'apps/web': {
      entry: [
        // The stand-ins for TanStack Start's modules, which .storybook/main.ts
        // puts in their place through Vite aliases.
        '.storybook/start-server-stand-in.ts',
        '.storybook/start-stand-in.ts',
        // Read by Paraglide's compiler and its Vite plugin.
        'project.inlang/paraglide.config.ts',
        // TanStack Start's entries, where vite.config.ts puts them. knip's
        // TanStack plugin looks for them in src.
        'src/app/client.tsx',
        'src/app/server.ts',
      ],
      // project.inlang/settings.json loads the plugin by its path in
      // node_modules.
      ignoreDependencies: ['@inlang/plugin-message-format'],
    },
    'packages/db': {
      // The migrator loads each migration from the folder by its file name
      // (src/migrator.ts).
      entry: ['migrations/*.ts'],
    },
    'packages/graph': {
      // Run by hand on the worker's machine, to rehearse its error reports
      // (docs/recipes/production.md).
      entry: ['scripts/fail-job.ts'],
    },
  },
} satisfies KnipConfiguration;
