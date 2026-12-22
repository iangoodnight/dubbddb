# dubbddb

[![CI](https://github.com/iangoodnight/dubbddb/actions/workflows/ci.yml/badge.svg)](https://github.com/iangoodnight/dubbddb/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Pronounced "dubbed DB." A fan-curated database of anime dub voice
actors, explored as a graph: who voiced whom, in which dub, and how
any two actors are connected through the shows they share.

> **Status:** early development. Version 0.1.1 opens
> [production](https://dubbddb.com), whose catalog stays empty until
> the curators' beta (milestone M1 in the [roadmap](docs/roadmap.md))
> begins. Every push to `main` deploys to
> [staging](https://staging.dubbddb.com), which holds fictional data.
> The [API's](apps/api/CHANGELOG.md) and the
> [web app's](apps/web/CHANGELOG.md) changelogs list what each release
> changed.

## Stack

TypeScript end to end, in a pnpm workspace:

- **Web:** React pages rendered on the server with TanStack Start,
  with Sigma.js drawing the graph.
- **API:** Fastify, with request and response schemas shared as Zod
  schemas, and described in OpenAPI 3.1 in
  [`apps/api/openapi.json`](apps/api/openapi.json).
- **Data:** Postgres is the system of record. Neo4j holds a read model
  of the credit graph that can be rebuilt from Postgres at any time.
- **Hosting:** Fly.io runs the web app, the API, the graph worker, and
  Neo4j, with Fly's managed Postgres.
  [Staging](docs/recipes/staging.md) and
  [production](docs/recipes/production.md) cover setting them up.

The [architecture decision records](docs/decisions/README.md) explain
each of these choices and the alternatives considered.

## Development

Requires Node 26 (see `.nvmrc`), pnpm 12, Docker, and Google Chrome
for the end-to-end tests. Older pnpm versions can fail to switch to
the version pinned in `package.json`, or add their own entries to
`pnpm-lock.yaml`, so [update pnpm](https://pnpm.io/installation)
first. The stories run in the Chromium build that Playwright pins,
which `pnpm browser:install` downloads, about 100 MB
([ADR 0026](docs/decisions/0026-browser-tests-in-playwrights-chromium.md)).

```sh
pnpm install         # dependencies, plus the git hooks
pnpm check           # format check, lint, type check, and unused code
pnpm test            # tests, which start their own Postgres and Neo4j in Docker
pnpm browser:install # Playwright's Chromium, once, for the stories
pnpm e2e             # the web app's smoke tests in Chrome, against the whole stack
pnpm test-storybook  # the web app's stories, each a test in Chromium
```

Postgres and Neo4j run locally in Docker.
[Local development](docs/recipes/local-development.md) shows how to
start them and run the API and the web app.

The web app's
[published Storybook](https://main--6b2829895b4a2fd6d6969d70.chromatic.com),
built from `main`, shows its components in each of their states, with
fictional data.

[CONTRIBUTING.md](CONTRIBUTING.md) explains how work moves from an
issue to a merged pull request, and the commit format the git hooks
check.

## License

This repository is under the [MIT License](LICENSE). The data that
curators contribute to dubbddb's catalog is released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), as
[ADR 0015](docs/decisions/0015-contributed-data-under-cc0.md)
explains.
