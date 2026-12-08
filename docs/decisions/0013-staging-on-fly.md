# 0013. Staging runs on Fly.io, the web app included

- Status: accepted
- Date: 2026-12-08

## Context

[ADR 0007](0007-branches-and-releases.md) has every push to `main`
deploy to staging, and production follow releases. Staging is the
walking skeleton's last piece: every layer running somewhere other
than a laptop, on fictional data, for the maintainer and a few
friends. It sees little traffic, and its cost comes out of the
maintainer's pocket.

Four things run there:

- **The API,** a Fastify server that runs its TypeScript source on
  Node 26, as in development.
- **The graph worker,** a graphile-worker process that projects
  catalog writes into Neo4j. It listens for new jobs with
  LISTEN/NOTIFY, so it needs a direct connection to Postgres, not one
  through a transaction-mode pooler
  ([ADR 0003](0003-graph-projection.md)).
- **Postgres 18 and Neo4j.** Neo4j holds only a read model, which
  `graph:rebuild` recreates from Postgres
  ([ADR 0001](0001-postgres-with-a-graph-read-model.md)).
- **The web app,** which renders its pages on the server with TanStack
  Start ([ADR 0009](0009-server-rendered-web-app.md)). ADR 0009 left
  its host to this deploy. Start's build is a set of files for the
  browser and a server build whose default export is a web-standard
  `fetch` handler. Start's hosting guide reaches Vercel and plain Node
  servers through Nitro, whose version 3 was a release candidate in
  December 2026, and Netlify and Cloudflare through plugins of their
  own. It also allows any Node server that serves the browser's files
  and passes every other request to that `fetch` handler.

The plan agreed when the project started put the API and the worker on
Fly.io from one image, Neo4j on a Fly Machine with a volume, and
Postgres on a managed service. It put the web app on Vercel, before
the web app needed a server.

## Decision

Staging runs on Fly.io, in the `iad` region, as three apps and a
managed database:

- **`dubbddb-staging-api`** runs the API and the graph worker as two
  process groups of one image. Before a deploy updates any machine, a
  release command applies the Postgres migrations from a machine of
  its own, and a failure stops the deploy while the running machines
  keep serving. The worker applies the graph's schema each time it
  starts, as it does in development.
- **`dubbddb-staging-web`** runs the web app. srvx, a Node server with
  no dependencies, answers with the build's files for the browser and
  passes every other request to the server build. The end-to-end tests
  run the same server.
- **`dubbddb-staging-neo4j`** runs Neo4j Community from the image the
  local stack pins, on one machine with 1 GB of memory and a volume
  for its data. It has no public address: the API and the worker reach
  it over Fly's private network.
- **Postgres** is Fly Managed Postgres 18 on the Developer plan, whose
  only connection is direct, as the worker needs.

The images come from one `Dockerfile` at the root of the repository.
`api` holds the production dependencies of the API and the packages it
uses, and is the same in every environment. `web` holds the web app's
build, which carries the API's address, so each environment builds its
own. Both run Node 26 as an unprivileged user, on a base image pinned
to a digest that Dependabot updates.

CI deploys staging from `main` once `check`, `e2e`, and `images` have
passed: it builds both images, pushes them to Fly's registry, and
deploys the API and then the web app. The job runs in a `staging`
GitHub environment that only `main` can deploy to, which holds a
deploy token for each app. The `images` job builds both images on
every pull request and starts them against Postgres and Neo4j from the
local stack. Neo4j's app is deployed by hand, when its image or its
settings change.

Staging uses Fly's `fly.dev` addresses. The API and the web app stop
their machines when no requests come, and start them again on the next
one. The worker and Neo4j keep running.

## Considered alternatives

- **The web app on Vercel, through Nitro 3.** Vercel builds a preview
  of every pull request and serves pages from a CDN, and the
  maintainer's other web app already runs there. But Nitro 3 was a
  release candidate, Start's guide called its Vite plugin still under
  active development, and one service would run on a second platform.
- **The web app on Netlify, through its Start plugin.** The plugin is
  stable, Netlify is one of Start's hosting partners, and it also
  builds previews. It would bring a new vendor for one service.
- **The web app on Cloudflare Workers.** Rendering at the edge, and a
  free tier. But Workers run workerd, not Node, so pages would render
  in a runtime that development and the tests don't use, and wrangler
  brings a large toolchain into the workspace.
- **A managed Neo4j, such as AuraDB.** No machine to run. But free
  databases pause when idle, staging's data would cross the public
  internet, and the Neo4j version wouldn't follow the image that the
  local stack and the tests pin.
- **Postgres with a connection pooler,** on Managed Postgres's Basic
  plan. It adds PgBouncer and high availability for several times the
  Developer plan's price, and staging needs neither. The worker would
  still need the direct connection.

## Consequences

- One platform runs all of staging: one CLI for deploys, logs, and
  rollbacks, and one bill. The Developer plan costs $4 a month, and
  Fly bills machines by the second they run.
- The web app's server is the project's to run. srvx sends no
  `Cache-Control` header with the browser's files, so caching them in
  a CDN ([ADR 0009](0009-server-rendered-web-app.md), M3) needs
  headers of its own.
- There are no preview deploys of pull requests; the end-to-end tests
  and the `images` job check a pull request before it merges. `images`
  joins the checks that the ruleset requires
  ([ADR 0012](0012-ruleset-on-main.md)).
- The Developer plan has no pooler, no standby, 20 connections, and up
  to 5 GB of storage. Backups are included. Production chooses its own
  plan.
- After a quiet spell, the first request waits a few seconds while the
  machines start.
- Updating Neo4j takes a hand deploy. A test fails until staging's Fly
  config names the image the local stack runs, so an update can't
  merge without it. Since Neo4j holds a read model, a failed upgrade
  can start from an empty volume and rebuild the graph.
- Every request reaches the API through Fly's proxy, and the last
  address that the proxy adds to `X-Forwarded-For` is the app's own,
  so the API doesn't trust the header on staging. Its rate limit then
  counts all requests as one client's, which suits staging's traffic.
  Counting each reader on their own, through the `Fly-Client-IP`
  header or otherwise, waits for production, where server-rendered
  pages, whose API requests all come from the web app, need a rule
  too.

## Links

- [#37](https://github.com/iangoodnight/dubbddb/issues/37): the issue
  this ADR was written under
- [`docs/recipes/staging.md`](../recipes/staging.md): setting up,
  deploying, and rolling back staging
- [ADR 0007](0007-branches-and-releases.md): staging follows `main`
- [ADR 0009](0009-server-rendered-web-app.md): the server-rendered web
  app, which left its host to this ADR
- [TanStack Start: hosting](https://tanstack.com/start/latest/docs/framework/react/guide/hosting)
- [srvx](https://srvx.h3.dev/)
- [Fly.io: Managed Postgres](https://fly.io/docs/mpg/)
- [Fly.io: request headers](https://fly.io/docs/networking/request-headers/)
