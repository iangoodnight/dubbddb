# Local development

dubbddb runs against a local Postgres and a local Neo4j, which Docker
Compose starts from `infra/compose.yaml`, beside Mailpit, which
catches the mail the API sends.

## Requirements

- Node 26 and pnpm 12, as the [README](../../README.md#development)
  describes.
- Docker with Compose v2.
- Playwright's Chromium, for the end-to-end tests and the stories
  ([ADR 0026](../decisions/0026-browser-tests-in-playwrights-chromium.md)).
  `pnpm browser:install` downloads it, about 100 MB, into Playwright's
  cache outside the repository, and needs running again after a
  Playwright update that moves the build. A run without it fails,
  saying that Playwright's executable doesn't exist, and suggests
  `npx playwright install`, which downloads every browser that
  Playwright supports; `pnpm browser:install` downloads only this one.

## First run

Copy the example environment. Its values work as they are, and they're
only for this machine:

```sh
cp .env.example .env
```

Start the stack. The command returns once every service reports
healthy:

```sh
pnpm stack:up
```

The first run downloads the Postgres, Neo4j, and Mailpit images, about
600 MB together.

## Connecting

| Service       | Address                                        | Credentials                             |
| ------------- | ---------------------------------------------- | --------------------------------------- |
| Postgres      | `postgresql://localhost:5433/dubbddb`          | `POSTGRES_USER` and `POSTGRES_PASSWORD` |
| Neo4j Browser | [http://localhost:7474](http://localhost:7474) | `neo4j` and `NEO4J_PASSWORD`            |
| Neo4j Bolt    | `bolt://localhost:7687`                        | `neo4j` and `NEO4J_PASSWORD`            |
| Mailpit       | [http://localhost:8025](http://localhost:8025) | none                                    |

Every service listens on the loopback address only. Postgres uses port
5433 rather than 5432, so it can run beside another local Postgres. If
a port is already in use, change it in `.env`.

## Everyday commands

- `pnpm stack:logs` follows every service's logs.
- `pnpm stack:down` stops the stack and keeps its data.
- `pnpm stack:down --volumes` stops the stack and deletes its data,
  for a fresh start. Do this after changing a password in `.env`,
  because both databases set their passwords only when their data is
  first created.

## Migrations

`pnpm db:migrate` applies pending migrations to the database at
`DATABASE_URL`, which `.env.example` points at the local stack.
[`packages/db/migrations`](../../packages/db/migrations/README.md)
explains how to write one, and `pnpm db:codegen` regenerates the
Kysely types afterward.

`pnpm graph:migrate` applies the graph's schema to the stack's Neo4j:
a uniqueness constraint on the id of each kind of node. Every
statement in it is idempotent, so it can run any number of times.

## Fixtures

`pnpm db:fixtures` applies pending migrations and loads a small,
fictional catalog: four works, ten people, and their credits,
including a series with two English dubs and a character who appears
in two works. It loads only into a database on this machine, and only
into an empty catalog; `pnpm db:fixtures --reset` replaces what's
there. No real person appears in the fixtures or the tests.

## The graph worker

Every write to the catalog queues a job, in the same transaction, to
copy that row into Neo4j. `pnpm graph:worker` runs the worker that
does the copying, and keeps running until you stop it;
`pnpm graph:worker --once` works through the queue and exits. After
loading the fixtures, run it once to fill the graph. A job that fails
is retried later, and shows in the worker's output; with `SENTRY_DSN`
set, as in staging and production, it's also reported to Sentry.

The jobs share graphile-worker's `graph` queue, which runs one job at
a time even when several workers are running. A job copies its row as
it is when the job runs, so the graph ends up matching Postgres
whatever order the jobs run in.

While it runs, the worker also deletes, every minute, what accounts no
longer need: sessions and sign-in codes past their end, invitations
that expired unused, and each count of requests once the window it
limits has passed.

## Rebuilding the graph

`pnpm graph:rebuild` deletes everything in Neo4j and copies every row
from Postgres again. Run it when the graph has drifted from Postgres,
or after `pnpm db:fixtures --reset`, which empties the tables with
`TRUNCATE` and so queues no jobs to delete the old nodes.

The rebuild runs as a job in the `graph` queue, so it can't overlap a
copy. The command works through the queue itself, unless a running
`pnpm graph:worker` takes the job first; then it says the rebuild is
queued, and the worker's log shows when it finishes.

## The API

`pnpm api:dev` runs the API at
[http://localhost:3000](http://localhost:3000) against the stack, and
restarts it when a file changes. `GET /health` reports whether it
reaches both databases:

```sh
curl http://localhost:3000/health
```

It answers 200 with `"status": "ok"` when both databases answer, and
503 otherwise. Every error comes back as problem details (RFC 9457),
with a `code` that the web app turns into a message.
[HTTP API conventions](../conventions/http-api.md) lists the rules
every route follows.

`apps/api/openapi.json` describes every route in OpenAPI 3.1. After
changing a route or a schema in `@dubbddb/contracts`,
`pnpm api:openapi` regenerates it, without either database. A test
fails until it's current, and `pnpm lint` checks it with Redocly CLI.

## Accounts

The API serves accounts with the Accounts lines of `.env.example`: its
own address, the secret that signs sessions, who may sign up, and
where email goes. It won't start without them, so copy any that `.env`
lacks. `API_URL` and `VITE_API_URL` name the same host, `localhost`,
so the browser sends the session cookie with the web app's calls
([ADR 0016](../decisions/0016-accounts-and-sign-in.md)).

Sign-in codes, like all of the API's email, go to Mailpit, whose page
at [http://localhost:8025](http://localhost:8025) shows each message
as it arrives. During the beta, a first sign-in needs an invitation.
`pnpm api:invite-admin` prints a link to the web app's invitation page
that makes one admin account within a day, and that admin can invite
others.

Signing in with GitHub or Discord needs an OAuth app of your own at
each, calling back to the web app's page,
`http://localhost:5173/sign-in/callback/github`, or
`/sign-in/callback/discord`, which posts what the provider sends to
the API
([ADR 0025](../decisions/0025-a-provider-sends-people-back-to-a-page-that-posts.md)),
and asking for the account's email address. Make one under
[GitHub's developer settings](https://github.com/settings/developers)
or in
[Discord's developer portal](https://discord.com/developers/applications),
and put its id and secret in `.env` as `GITHUB_CLIENT_ID` and
`GITHUB_CLIENT_SECRET`, or `DISCORD_CLIENT_ID` and
`DISCORD_CLIENT_SECRET`. Without them, sign in with a code.

## The web app

`pnpm web:dev` runs the web app at
[http://localhost:5173](http://localhost:5173) and updates the page in
the browser as files change. Each page renders on the server first, as
it will in production. The API's `CORS_ORIGINS` allows this address,
so the dev server stops with an error when another program holds the
port, rather than move to one the API would refuse.

The pages read the catalog from the API at `VITE_API_URL`, which
`.env.example` sets to the address `pnpm api:dev` listens at. A `.env`
copied before the web app existed needs that line too. With the stack,
the fixtures, and the API running, a person's page is at
`/people/<id>`, with an id from the `person` table.

The router plugin rewrites `apps/web/src/app/routeTree.gen.ts`
whenever a file under `apps/web/src/app/routes` changes. Commit it
with the routes: the type check reads it, and it lists every route.

`pnpm build` builds the web app for the server and the browser, as CI
does, and `pnpm web:start` serves that build as staging does: srvx
answers with the files in `apps/web/dist/client` and passes every
other request to the server build. It listens on port 3000, the API's
port, unless `PORT` says otherwise, so with the API running, start it
as `PORT=5173 pnpm web:start`. The build carries `VITE_API_URL` as it
was when it was built.

### Where code goes

The web app's code is organized by feature
([ADR 0011](../decisions/0011-web-app-layout.md)). Under
`apps/web/src`, `app` holds the routes, the router, and TanStack
Start's entries. Each feature, such as `people`, has a folder in
`features` with its API calls, components, utilities, and messages.
Code that more than one feature uses goes in `components`, `config`,
`lib`, `messages`, or `styles`. A feature imports only that shared
code and its own files, and only `app` imports features. Tests sit
beside the code they test, and the helpers that only tests use go in
`testing`. A component's stories sit beside it, in
`<component>.stories.tsx`
([ADR 0021](../decisions/0021-stories-in-storybook.md)). An outside
package comes in through a seam: a folder in `lib`, such as
`lib/graph-drawing`, which draws graphs with Sigma, or
`components/ui`, which re-exports Radix Themes
([ADR 0018](../decisions/0018-tests-beside-code-and-libraries-behind-seams.md)).
The lint fails on an import that breaks these rules, and on a file
outside these folders. `pnpm check` also fails on a component in
`components` that no story or MDX docs page imports, unless
`apps/web/scripts/check-stories.config.ts` gives the reason it has
none.

### Messages

Every string the web app shows a reader lives in a `messages/en.json`
([ADR 0006](../decisions/0006-internationalization.md)): a feature's
own, or `apps/web/src/messages/en.json` for text that belongs to no
one feature. Components call a message by name, as in `m.siteName()`,
so each name is unique across the app. Paraglide compiles the messages
into `apps/web/src/lib/paraglide`, which git ignores: `pnpm install`,
the dev server, the build, and the checks all compile them first. A
new messages folder needs its path in
`apps/web/project.inlang/settings.json`, and a test fails until it is
there.

After changing an `en.json`, run `pnpm web:pseudo-locale`. It writes
`en-XA.json` beside each `en.json`: the pseudo-locale, in which every
letter is accented and every vowel doubled. A test fails until each
matches its `en.json`. The tests run in the pseudo-locale, so text
written into a component fails them. To see a page in it, set the
locale cookie in the browser's console and reload:

```js
document.cookie = 'PARAGLIDE_LOCALE=en-XA; path=/';
```

## Tests

Each test sits in a `__tests__` folder beside the code it tests, in
every package, and a package's test setup and helpers sit in its
`src/testing`, which only tests import
([ADR 0018](../decisions/0018-tests-beside-code-and-libraries-behind-seams.md)).
The images leave both out.

`pnpm test` starts throwaway Postgres and Neo4j containers through
Testcontainers, from the same images as the stack, and removes them
afterward. The tests never touch the stack's data.

`pnpm e2e` runs the Playwright smoke tests in `e2e`, in Playwright's
Chromium. It starts throwaway containers as well, loads the fixtures,
builds the graph, starts the API, and builds and serves the web app as
it runs in production, each on a free port. Every test runs in English
and again in the pseudo-locale. Specs take `test` from `e2e/test.ts`,
whose page fails the test if it logs an error, or if axe finds that
the page the test ends on breaks WCAG 2.2 at level A or AA, or one of
axe's best practices. A test that moves through several pages also
calls `checkAccessibility`, from the same file, on each page before it
leaves. A test that expects its page to log an error names that error
in `expectedErrors`, through `test.use`, and fails unless the page
logs it. A failed test keeps a trace in `e2e/test-results`, which
`pnpm --filter @dubbddb/e2e exec playwright show-trace` replays.

The tests run headless, in the shell that `pnpm browser:install`
downloads. A run that shows the browser, such as `pnpm e2e --headed`
or `pnpm e2e --debug`, needs Playwright's full build, Chrome for
Testing, which
`pnpm --filter @dubbddb/e2e exec playwright install chromium`
downloads, about 200 MB. The trace viewer opens in that build when
it's installed, or else in an installed Chrome or Edge.

### Stories

`pnpm test-storybook` runs every story in `apps/web` as a test in
Playwright's Chromium, through Vitest's browser mode, twice: in light
mode and English, and in dark mode and the pseudo-locale. A story
fails on an error while it renders, a failed play function, a
violation that axe finds, or anything written to `console.error` or
`console.warn`, and a failure's message links to the story in a
running Storybook. Neither the stack nor the API needs to be running.

`pnpm web:storybook` runs Storybook at
[http://localhost:6006](http://localhost:6006), and updates it as
files change, apart from the messages, which it compiles as it starts:
restart it after changing an `en.json`. Its toolbar switches the theme
between light and dark, and the locale between English and the
pseudo-locale, for every story. Each component has a docs page, made
from its JSDoc and its stories, and the accessibility panel shows what
axe finds in the story on screen. `pnpm build-storybook` builds the
static site into `apps/web/storybook-static`, as CI does, with
`preview-stats.json`, the graph of modules that Chromatic reads.

Chromatic's visual tests run only in CI, on every push to a branch
([ADR 0022](../decisions/0022-visual-tests-in-chromatic.md)), and
[CONTRIBUTING](../../CONTRIBUTING.md#stories) covers reviewing them.
After the project's first ten builds, a build snapshots only the
stories that its changes can affect, which TurboSnap traces through
`preview-stats.json`. Paraglide compiles the messages into a folder
git ignores, outside what TurboSnap can trace, so a change to the
messages snapshots every story.

## Image updates

The images are pinned to exact versions and digests. Dependabot
proposes updates every Monday, once a release is three days old. It
skips new major versions of Postgres, which need a data migration and
are upgraded on purpose. Neo4j holds only a read model, so after a
Neo4j upgrade its data can be deleted and rebuilt from Postgres with
`pnpm graph:rebuild`. Staging runs the same Neo4j image, and a test
fails until `infra/fly/staging/neo4j.toml` names it too;
[Staging](staging.md) covers deploying it.

The root `Dockerfile` builds the images that staging runs, on a Node
image that Dependabot updates the same way, apart from new major
versions of Node, which follow `.nvmrc`.
