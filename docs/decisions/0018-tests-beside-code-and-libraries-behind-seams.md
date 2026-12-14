# 0018. Tests sit beside the code they test, and the apps reach outside libraries through seams

- Status: accepted
- Date: 2026-12-13

## Context

[ADR 0011](0011-web-app-layout.md) kept each package's tests in its
`test` directory, in folders that mirror `src`. The workspace has 53
such files, and the mirror drifts as code moves: the web app's
`test/app/routes/home.test.tsx` tests `src/app/routes/index.tsx`, and
only a reader's memory ties the two together. A test reaches the code
it tests by climbing out of `test` and back into `src`, and nothing on
the code's side shows which modules have no tests.

The apps also import outside libraries wherever they use them. The web
app imports Radix Themes in six files, Sigma and graphology in two,
and `@goodnight-dev/react-hooks` in two; the API imports Kysely and
the Neo4j driver in three. Upgrading, replacing, or mocking one of
them means visiting every file that imports it. Radix Themes has had
no release since January 2026 ([ADR 0010](0010-radix-themes.md)), so
replacing it is a real possibility. The curators' beta brings more
libraries into both apps: Better Auth, an email client, error
monitoring, a bot check, and a form library.

## Decision

### Tests sit beside the code they test

- **`__tests__` folders.** Each test file sits in a `__tests__` folder
  beside the code it tests, in every package: the tests of
  `src/features/people/components/person-page.tsx` are in
  `src/features/people/components/__tests__/person-page.test.tsx`.
  Code outside `src`, such as a package's scripts and fixtures, keeps
  its tests the same way.
- **`src/testing`.** A package's own test setup and helpers, such as
  Vitest's global setup and the web app's render helpers, sit in
  `src/testing`, which only tests import. Helpers that several
  packages share stay in `@dubbddb/testing`, and the end-to-end tests
  stay in `e2e`.
- **Out of the images.** The images leave out every `__tests__` folder
  and `src/testing`, and CI fails if either image holds a test file.
- **Out of the routes.** TanStack Router reads every file in the
  routes directory as a route, so it ignores `__tests__` folders
  there.

This replaces ADR 0011's rule that tests stay in each package's `test`
directory.

### The apps reach outside libraries through seams

- **Seams.** An app imports an outside package only in a seam: a
  folder in `src/lib` named for what it does, such as
  `src/lib/graph-drawing`, which exports an interface of the app's
  own, or `src/components/ui`, which wraps the UI kit. The rest of the
  app imports the seam.
- **Frameworks.** An allowlist exempts the frameworks the code is
  written in, which a seam would only repeat: React, TanStack Router,
  Start, and Query, and Zod in the web app, and Fastify, its plugins
  and Zod type provider, and Zod in the API. The workspace's own
  packages and Node's built-in modules aren't outside packages.
- **Packages.** Each package in `packages` is the seam for the
  libraries it wraps: `@dubbddb/db` for Kysely and `pg`,
  `@dubbddb/graph` for the Neo4j driver and graphile-worker, and
  `@dubbddb/testing` for Testcontainers. The apps reach those
  libraries through the packages.
- **Test tools.** Only tests and `src/testing` import the tools that
  run tests, such as Vitest, Testing Library, MSW, fast-check, and
  `@dubbddb/testing`.
- **Enforced.** eslint-plugin-boundaries refuses an outside import
  anywhere else, so a new library needs a seam or a place on the
  allowlist, decided in the pull request that brings it.

## Considered alternatives

- **Test files beside the code, without a folder.** A
  `person-page.test.tsx` next to `person-page.tsx` is as close as a
  test can be, but it doubles the files in a folder, and code and
  tests interleave in every listing.
- **The mirrored `test` trees** of ADR 0011. They keep `src` free of
  tests, at the cost of the drift and the climbing imports above.
- **A list of libraries to wrap,** with every other import allowed. A
  library is listed only once it has spread, and each new one gets in
  by default.
- **No rule.** Seams kept by convention erode, one direct import at a
  time.
- **Seams that only re-export a library.** They pass the rule, and the
  UI kit's seam is one, since the kit's components are themselves the
  interface. Elsewhere they leave the app written against the
  library's API, so replacing the library still means rewriting the
  code that uses it.

## Consequences

- A module and its tests move together, and a folder without a
  `__tests__` folder beside its code shows untested code at a glance.
- Vitest finds the tests in `__tests__` folders, and coverage leaves
  out `__tests__` and `src/testing`.
- Adding a library to an app takes a seam first, or a line on the
  allowlist, and the lint error says which import broke the rule.
- Upgrading or replacing a library touches its seam, and a test can
  mock a seam in one place. The person page's graph, and the explorer
  after it, draw through `src/lib/graph-drawing`, so Sigma,
  graphology, and ForceAtlas2 stay inside it.
- `src/components/ui` re-exports the Radix Themes components the app
  uses, one file for each group. ADR 0011's rule against re-exporting
  files covers the app's own folders; these files re-export a library.
  Radix Themes' stylesheets stay imported by `src/styles/global.css`,
  since the rule reads only JavaScript's imports.
- The API still writes its queries with Kysely's query builder, on the
  database that `@dubbddb/db` creates and types. The package is the
  seam for Kysely's setup and types, not for each query; moving the
  queries into it would be a decision of its own.

## Links

- [#67](https://github.com/iangoodnight/dubbddb/issues/67): the move
  and the lint rule
- [ADR 0011](0011-web-app-layout.md): the web app's layout, whose rule
  on tests this ADR replaces
- [ADR 0010](0010-radix-themes.md): Radix Themes
- [eslint-plugin-boundaries](https://www.jsboundaries.dev/)
- [TanStack Router: file-based routing](https://tanstack.com/router/latest/docs/framework/react/routing/file-based-routing)
