# dubbddb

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

Requires Node 26 (see `.nvmrc`) and pnpm 12. pnpm 10 and later switch to the
exact version pinned in `package.json` automatically.

```sh
pnpm install
```

## License

[MIT](LICENSE)
