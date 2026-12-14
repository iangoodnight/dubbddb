# 0011. The web app's code is organized by feature, with enforced import boundaries

- Status: accepted, its rule on tests superseded by
  [0018](0018-tests-beside-code-and-libraries-behind-seams.md)
- Date: 2026-12-06

## Context

The web app starts with one page, and the roadmap adds search, pages
for characters, works, and productions, an explorer, paths between
people, and then editing, review, and accounts. Code grouped by kind,
with every component in one folder and every hook in another, spreads
each of those across the tree, and lets any module import any other.
Over time the imports tangle, and no one can tell which code a change
reaches.

React leaves the layout to each project, and TanStack Router needs its
route files in one directory. Two published conventions cover the
rest: Bulletproof React, which splits shared code from features and
lets only the application layer combine them, and Feature-Sliced
Design, which divides the code into more layers with stricter rules.

## Decision

The web app follows Bulletproof React's project structure. Under
`src`:

- **`app`** is the application layer: the route files, which TanStack
  Router reads from `app/routes`, the router, the server entry, and
  the setup of the document. Route files stay thin: a loader that
  calls a feature, and a component that renders one.
- **`features`** holds one folder for each feature, with everything it
  needs: its API calls and queries in `api`, its `components`, its
  `utils`, and its `messages`.
- **`components`** holds the UI that more than one feature uses, or
  that the app uses directly.
- **`config`** holds the settings read from the environment.
- **`lib`** holds the API client and other preconfigured libraries,
  including the messages that Paraglide compiles.
- **`messages`** holds the UI text that belongs to no one feature.
- **`styles`** holds the global stylesheets.
- **`hooks`** and **`utils`** hold global hooks and utilities, and
  appear with their first module.

Imports go one way. Shared code (everything but `app` and `features`)
imports only shared code. A feature imports shared code and its own
files, never another feature: what two features need moves to shared
code. Only `app` imports features. eslint-plugin-boundaries enforces
these rules, and every file in `src` has to belong to one of these
folders.

Modules import each other's files directly, rather than through an
`index.ts` that re-exports a folder. Re-exporting files slows Vite's
dev server and gets in the way of tree-shaking, so Bulletproof React
no longer recommends it.

Tests stay in the package's `test` directory, as in every package in
the repository, in folders that mirror `src`.

## Considered alternatives

- **Feature-Sliced Design.** It divides the code into more layers
  (pages, widgets, features, entities, and shared code) and gives each
  slice a public API. That is more structure and ceremony than an app
  of this size needs, its own linter, Steiger, is still in a 0.x
  release, and public APIs mean the re-exports that this decision
  avoids.
- **Colocating code with routes.** TanStack Router ignores files in
  folders that start with `-`, so a route's components can sit beside
  it. A page's code stays with its route, but code that two routes
  share has no defined place, and nothing stops one route from
  importing another's internals.
- **Grouping by kind.** Top-level `components`, `hooks`, and `api`
  folders are simple to start with, but they spread each feature
  across the tree and put no limit on imports.

## Consequences

- A new feature is a new folder in `features`. Its messages also need
  their path added to `project.inlang/settings.json`, since Paraglide
  reads the message files from a list.
- Paraglide compiles every message into one set, so message names have
  to be unique across the app. Prefixes such as `person` and `graph`
  show which feature a message belongs to. The import rules can't keep
  a feature from calling another feature's messages.
- When a second feature needs a feature's code, such as the explorer
  needing the neighborhood graph, the code moves to `components` or
  `lib` first.
- A wrong import is a lint error, in the editor and in CI, naming both
  sides.

## Links

- [Bulletproof React: project structure](https://github.com/alan2207/bulletproof-react/blob/master/docs/project-structure.md)
- [Feature-Sliced Design](https://feature-sliced.design/)
- [eslint-plugin-boundaries](https://www.jsboundaries.dev/)
- [TanStack Router: file-based routing](https://tanstack.com/router/latest/docs/framework/react/routing/file-based-routing)
- [ADR 0006](0006-internationalization.md): the messages and Paraglide
- [ADR 0009](0009-server-rendered-web-app.md): TanStack Start and its
  routes
