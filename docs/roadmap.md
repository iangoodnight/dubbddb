# Roadmap

dubbddb is built in milestones, and each one ends in a release
([ADR 0007](decisions/0007-branches-and-releases.md)). This page lists
what each milestone delivers. GitHub issues track the work itself, and
the plan changes as the project does.

## M0: Walking skeleton (0.1.0)

Released as 0.1.0. The thinnest version of every layer, connected end
to end and deployed to staging: a person and their neighborhood, read
from both databases and drawn as a graph. The
[API's](../apps/api/CHANGELOG.md) and the
[web app's](../apps/web/CHANGELOG.md) changelogs list what it holds.

### Done

- A pnpm workspace with strict TypeScript, ESLint, and Prettier
  settings, and strict supply-chain rules for dependencies.
- Git hooks and a `pnpm check` script, with CI and Dependabot.
- Issue forms, a pull request template, and the contributing,
  security, and conduct documents.
- The founding decisions, recorded as
  [ADRs 0001 to 0007](decisions/README.md).
- **Local stack:** Postgres 18 and Neo4j Community Edition in a
  Compose stack, pinned and health-checked, with a local-development
  guide.
- **Database:** Kysely, migrations, and Testcontainers helpers;
  Turborepo for workspace tasks; the catalog schema from
  [ADR 0002](decisions/0002-catalog-model.md), with UUIDv7 keys; and
  fictional fixtures, with no real people in test data.
- **Graph projection:** the Neo4j schema, the graphile-worker sync
  from [ADR 0003](decisions/0003-graph-projection.md), and
  `graph:rebuild`, with a property test that syncing step by step and
  rebuilding produce the same graph.
- **API:** Fastify with the conventions from
  [ADR 0005](decisions/0005-http-api-conventions.md), the shared
  contracts and OpenAPI document from
  [ADR 0004](decisions/0004-shared-zod-contracts.md), a health route
  that reports on both databases, a person, and their neighborhood
  from Neo4j.
- **Web:** server-rendered pages with TanStack Start
  ([ADR 0009](decisions/0009-server-rendered-web-app.md)), Radix
  Themes, internationalization from
  [ADR 0006](decisions/0006-internationalization.md), a neighborhood
  drawn with Sigma with a text alternative for screen readers, and
  Playwright smoke tests that also run in the pseudo-locale.
- **Staging:** the API, the graph worker, Neo4j, and the web app on
  Fly.io, with Fly's managed Postgres 18, deployed from `main`
  ([ADR 0013](decisions/0013-staging-on-fly.md)).

## M1: Curators' beta (0.2.0)

Accounts, editing, and moderation, so the first curators can start
entering dub credits. Production opened at 0.1.1, at
https://dubbddb.com, with an empty catalog until the beta.

- ADRs for authentication, the edit and moderation model, and the
  license for contributed data.
- Sign-in with GitHub, Discord, or email through Better Auth, with
  contributor, trusted, moderator, and admin roles.
- Every change is a proposed edit with at least one citation. Applying
  one writes the change, a revision, and a graph sync job in one
  transaction.
- A review queue. Trusted editors' edits apply immediately, and new
  accounts' edits are always reviewed.
- History for every entity, with diffs, where a revert is itself an
  edit.
- An editor built on the shared schemas, with typeahead pickers.
- Rate limits, email verification, and a bot check at signup.
- Production, with an invite-only beta.

## M2: Explorer (0.3.0)

The graph, open for browsing.

- Search across names and aliases.
- Pages for people, characters, works, and productions.
- A neighborhood explorer: click to expand, filter by production, and
  see English dubs by default, with busy nodes condensed to their top
  co-stars.
- Degrees of separation through shared productions, with shareable
  URLs and each path also shown as a list, plus an ADR on what counts
  as a connection.

## Then: original-language casts

The original-language productions the schema already holds become
visible: editor support, a language filter in the explorer, and paths
that cross languages through a shared character.

## M3: Public launch (1.0.0)

- CDN caching for public reads.
- Error monitoring with Sentry for the web app and the API.
- Open Graph preview cards for shared paths.
- An accessibility review, and a security review against the OWASP
  ASVS.
- Point-in-time recovery for Postgres, and a rehearsed
  `graph:rebuild`.
- Open signups.

## Later

- Voting, and promotion to trusted editor.
- Community detection and centrality through Neo4j's Graph Data
  Science plugin, feeding a view of the whole network.
- Data dumps under the contribution license.
- Rendered API documentation.
- Possibly an MCP server.
- Real UI languages, if there is demand for them.
- Upgrades to Fastify 6, Postgres 19, and TypeScript 7, once
  typescript-eslint supports it.
