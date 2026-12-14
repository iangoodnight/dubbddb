# 0019. Production runs on Fly.io in its own organization, deployed from releases

- Status: accepted
- Date: 2026-12-14

## Context

Production opens at 0.1.1, before any account exists, and the
curators' beta opens there at 0.2.0. From then on it holds real
accounts and curators' work, so it has to be backed up and kept apart
from staging, which every merge redeploys and which holds fictional
data. Production follows releases: it deploys only when a GitHub
Release is published for a `vX.Y.Z` tag on `main`, and rolling back
means redeploying an earlier release
([ADR 0007](0007-branches-and-releases.md)).

Staging already runs on Fly.io: the API and the graph worker in one
app, the web app in another, Neo4j on a machine with a volume, and
Postgres on Managed Postgres's Developer plan
([ADR 0013](0013-staging-on-fly.md)). Production runs the same images.
Other decisions shape it:

- The web app and the API are hosts of one site, `dubbddb.com` and
  `api.dubbddb.com`, and the API's hostname points at Fly through A
  and AAAA records, never a CNAME. Staging moves to
  `staging.dubbddb.com` and `api.staging.dubbddb.com` before sign-in
  reaches it ([ADR 0016](0016-accounts-and-sign-in.md)). Safari caps
  at 7 days the cookies that a subdomain sets when it answers from an
  address unlike the site's: an IPv4 address that shares fewer than
  its first 16 bits with the site's, or an IPv6 address fewer than its
  first 64 bits.
- Every request reaches the API through Fly's proxy, so the API's rate
  limit counts every request as one client's. The web server calls the
  API while it renders a page, so those requests all come from it. ADR
  0013 left counting readers apart to production.
- Fly's Managed Postgres plans differ most in recovery. The Developer
  plan, at $4 a month, keeps one backup a day for one day and restores
  from a backup only, takes direct connections alone, 20 at most, and
  holds up to 5 GB. Basic, at $38 a month, adds point-in-time restore,
  keeps backups for 10 days, and adds a pooler beside the direct
  connection. Every plan runs a primary and a replica with automatic
  failover, and a cluster moves up a plan in place. The v1 quality bar
  asks for a restore to a point in time, rehearsed within 90 days
  before the release candidate.
- A Fly organization has one private network. The maintainer's
  personal organization holds staging and apps unrelated to dubbddb,
  and each of them can reach the others' machines over it.
- Fly's registry keeps the images that machines run, and may delete
  the others.
- Production asks search engines not to index it until the release
  candidate opens the site to everyone. A page that `robots.txt`
  disallows can still be indexed from links to it, and a crawler that
  never fetches a page never sees its `noindex`.

## Decision

### Where it runs

- **Production has a Fly organization of its own,**
  `dubbddb-production`, holding nothing else. Its private network
  reaches no other app, and no other app reaches its databases.
- **The same shape as staging,** in `iad`: `dubbddb-production-api`
  runs the API and the graph worker as two process groups of the `api`
  image, `dubbddb-production-web` runs the `web` image, and
  `dubbddb-production-neo4j` runs Neo4j Community on one machine with
  1 GB of memory and a volume, with no public address. Their
  configuration is in `infra/fly/production/`.
- **The API and the web app each keep one machine running,** with a
  second that starts under load or when the first's host fails, and
  stops again when idle. The worker and Neo4j run one machine each.
- **Postgres is Managed Postgres 18 on the Developer plan,** reached
  by its direct connection. The API's pool holds at most 5 connections
  on each machine, so two API machines, the worker, a release command,
  and a dump fit the plan's 20.
- **Backups:** the plan's daily backup, and a dump taken by hand
  through `fly mpg proxy` before each release is published and weekly
  while the beta runs, kept off Fly. Neo4j's volume keeps Fly's daily
  snapshots for 5 days, though `graph:rebuild` recreates the graph
  from Postgres.
- **Before the release candidate, Postgres moves up to Basic** in
  place, and a restore to a point in time is rehearsed there.

### Hostnames

- The web app answers at `dubbddb.com`, and `www.dubbddb.com` answers
  with a `308` to the same path on `dubbddb.com`. The API answers at
  `api.dubbddb.com`. Staging's web app and API answer at
  `staging.dubbddb.com` and `api.staging.dubbddb.com`.
- Each hostname has A and AAAA records for its app's addresses: Fly's
  shared IPv4 address and the app's own IPv6 address. Fly issues and
  renews the certificates through Let's Encrypt.

### Deploying and rolling back

- **A workflow deploys each published release.**
  `.github/workflows/deploy-production.yml` runs when a release is
  published, and on demand for a tag. It checks that the tag is an
  annotated tag whose signature GitHub has verified, and that `main`
  holds its commit. Then it builds both images from the tag, the web
  app's with production's API address, pushes them to Fly's registry,
  and deploys the API and then the web app. The API's release command
  applies the migrations first, as on staging, and a failure stops the
  deploy while the running machines keep serving.
- **The `production` environment** admits only `v*` tags and holds a
  deploy token for each app. Publishing the release is the approval,
  so it asks for no reviewer.
- **A rollback runs the same workflow for an earlier tag,** which
  rebuilds that release from its tag and deploys it without its
  release command: the database already holds every migration that
  release knows, and its migrator refuses the newer ones it doesn't. A
  release whose deploy failed is tried again by re-running its jobs.
- **A migration stays compatible with the release before it,** so
  rolling back one release never has to undo one. A change that would
  break the running release lands in two: the first adds what the new
  code needs, and a later one removes what the old code used.
- **A ruleset keeps `v*` tags from being updated or deleted.**

### Counting readers

- **The API counts each reader by address.** A setting names the
  header that holds the client's address, `Fly-Client-IP` behind Fly's
  proxy, and without it the API counts the address it was connected
  from.
- **The web server passes the reader's address along.** While it
  renders a page, it sends the address of the reader it renders for in
  a header, with a secret that both apps share. When the secret
  matches, the API counts that address instead of the web server's.
  Each reader then has one budget, whether the browser calls the API
  or a page render does.
- **The counts stay in each machine's memory,** so a reader whose
  requests spread over two machines gets up to twice the limit.

### Search engines

- While a setting says so, the API sends `X-Robots-Tag: noindex` with
  every response, and the web server with every page it renders.
  Staging always sends it, and production sends it until the release
  candidate. Nothing disallows crawling, so crawlers see the header.

## Considered alternatives

- **Postgres on the Basic plan from the first deploy.** Point-in-time
  restore and ten days of backups from the beta's first edit, and the
  restore rehearsed in M1. It costs $34 a month more while the catalog
  is empty or small, and the maintainer chose to keep costs down until
  the release candidate.
- **The Developer plan with a backup job of our own,** dumping on a
  schedule into object storage. Longer retention without the Basic
  plan, but a job, its storage, and its credentials to run, and a
  place outside the organization holding account details.
- **A custom private network in the personal organization.** One bill,
  and apps on it can't reach the organization's other apps. But an app
  can't move onto one, a mistake at creation joins the shared network
  silently, and Fly's docs don't say whether such an app reaches a
  Managed Postgres cluster.
- **The personal organization as it is.** Nothing to set up, but every
  other app in it, staging's included, could reach production's
  Postgres and Neo4j over the private network, guarded by passwords
  alone.
- **The web server exempt from the API's limits,** limiting the pages
  it renders itself. The API's rule stays simple, but each reader gets
  two budgets, and the web server would keep its counts in each
  machine's memory.
- **Trusting calls from the private network,** with the web server
  calling the API over Flycast and no secret. Nothing to rotate, but
  it rests on what Fly's proxy sets on a Flycast request, which Fly
  doesn't document.
- **Machines that stop when idle, as on staging.** The cheapest, but
  the first reader after a quiet spell waits for a machine to start,
  and the uptime check would wake them all the time anyway.
- **One machine each, with no standby.** Slightly cheaper, but down
  after a host failure until Fly starts the machine elsewhere.
- **Rolling back by redeploying an old image,** pushed to a registry
  of our own such as GitHub's, or found in Fly's. Faster, and the same
  bytes as before. A registry of our own needs its credentials in CI
  and on Fly, and Fly's may have deleted an image that no machine
  runs.
- **`robots.txt` disallowing every path.** It keeps crawlers out, but
  a disallowed page can still be indexed from links to it, and it
  covers only the web app.
- **A dedicated IPv4 address for each app,** at $2 a month each. Only
  needed for traffic other than HTTP, and staging's two apps' shared
  addresses already match on their first 16 bits, as their IPv6
  addresses do on their first 64.

## Consequences

- Production's organization needs a payment method of its own, or
  unified billing with the personal organization, which can't be
  undone.
- Until the release candidate, Postgres can lose up to a day of
  changes, back to its last backup, if both its primary and its
  replica fail, and a mistake found more than a day later can be
  restored only from the last dump. Edits keep their history and can
  be reverted ([ADR 0017](0017-edits-review-and-history.md)), so most
  mistakes need no restore.
- A dump holds account details. It is kept encrypted, and the privacy
  policy says where backups are kept and for how long.
- The Developer plan's 20 connections and 5 GB bound the beta. Running
  short of either moves Postgres up to Basic sooner. The move restarts
  the cluster's nodes, a short outage.
- A release reaches production a few minutes after it is published,
  and a rollback takes the same build. A rollback runs the workflow as
  it was at that tag, so a fix to the workflow reaches only later
  releases.
- The migrations rule binds every change to the schema, and review
  checks it.
- That Fly's proxy replaces a `Fly-Client-IP` header sent by the
  client is observed, not documented. A rehearsal on staging checks
  it, and the runbook records when.
- The shared secret lives in both apps' secrets, and changing it means
  setting it on both.
- Fly's docs now give the Developer plan a replica with automatic
  failover, which [ADR 0013](0013-staging-on-fly.md) says it lacks.
- The deploy tokens last a year, renewed with staging's.

## Links

- [#45](https://github.com/iangoodnight/dubbddb/issues/45): the issue
  this ADR was written under
- [`docs/recipes/production.md`](../recipes/production.md): setting
  up, deploying, and rolling back production
- [ADR 0007](0007-branches-and-releases.md): production follows
  releases
- [ADR 0013](0013-staging-on-fly.md): staging on Fly.io
- [ADR 0016](0016-accounts-and-sign-in.md): the hostnames and the
  cookie
- [Fly.io: Managed Postgres's plans](https://docs.fly.io/postgres/developer-plan)
- [Fly.io: isolating staging from production](https://docs.fly.io/blueprints/staging-prod-isolation)
- [Fly.io: custom private networks](https://docs.fly.io/networking/custom-private-networks)
- [Fly.io: request headers](https://docs.fly.io/networking/request-headers)
- [Fly.io: custom domains](https://docs.fly.io/networking/custom-domain)
- [Fly.io: rolling back](https://docs.fly.io/blueprints/rollback-guide)
- [WebKit: IP address cloaking](https://webkit.org/blog/15697/)
- [Google: blocking indexing with `noindex`](https://developers.google.com/search/docs/crawling-indexing/block-indexing)
- [GitHub: the Git tags API](https://docs.github.com/en/rest/git/tags)
