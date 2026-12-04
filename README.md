# dubbddb

[![CI](https://github.com/iangoodnight/dubbddb/actions/workflows/ci.yml/badge.svg)](https://github.com/iangoodnight/dubbddb/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

Pronounced "dubbed DB." A fan-curated database of anime dub voice actors,
explored as a graph: who voiced whom, in which dub, and how any two actors are
connected through the shows they share.

> **Status:** early development. The walking skeleton (milestone M0) is in
> progress, and nothing is deployed yet.

## Stack

TypeScript end to end, in a pnpm workspace:

- **Web:** Vite and React, with Sigma.js drawing the graph.
- **API:** Fastify, with request and response schemas shared as Zod schemas.
- **Data:** Postgres is the system of record. Neo4j holds a read model of the
  credit graph that can be rebuilt from Postgres at any time.

## Development

Requires Node 26 (see `.nvmrc`) and pnpm 12. Older versions can fail to switch
to the version pinned in `package.json`, or add their own entries to
`pnpm-lock.yaml`, so [update pnpm](https://pnpm.io/installation) first.

```sh
pnpm install   # dependencies, plus the git hooks
pnpm check     # format check, lint, and type check
```

Work starts from a GitHub issue and reaches `main` through a pull request, so CI
runs before anything merges. Branches are named `<type>/<issue>-<slug>`, such as
`feat/12-actor-page`. The pull request description says `Closes #<issue>`, so
the issue closes when the pull request merges.

Commits follow [Conventional Commits](https://www.conventionalcommits.org/) and
end with a `Refs: #<issue>` trailer:

```text
feat(web): add the actor page

Refs: #12
```

Git hooks check each commit message, fix and format staged files before a
commit, and run `pnpm check` before a push.

## License

[MIT](LICENSE)
