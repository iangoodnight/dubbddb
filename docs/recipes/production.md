# Production

Production runs the latest published release on Fly.io, in an
organization that holds nothing else
([ADR 0019](../decisions/0019-production-on-fly.md)). Publishing a
GitHub Release for a signed `vX.Y.Z` tag on `main` deploys it. This
page covers setting it up, deploying, backups, rolling back, and the
rehearsals that show each works.

| What                | Where                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------- |
| The web app         | `dubbddb-production-web`, at https://dubbddb.com (and `www.dubbddb.com`, which redirects)   |
| The API and worker  | `dubbddb-production-api`, at https://api.dubbddb.com                                        |
| Neo4j               | `dubbddb-production-neo4j`, at `dubbddb-production-neo4j.internal` (private)                |
| Postgres            | Managed Postgres cluster `dubbddb-production`, on the Developer plan, reachable only on Fly |
| Their configuration | [`infra/fly/production`](../../infra/fly/production) and the root `Dockerfile`              |
| The deploy          | [`.github/workflows/deploy-production.yml`](../../.github/workflows/deploy-production.yml)  |

The commands below need `flyctl`, signed in with `fly auth login`, and
the GitHub CLI, signed in with `gh auth login`, and run from the
repository root.

## Setting it up

Once, in this order. Production starts with an empty catalog: never
load the fixtures there.

1. Create the organization, and give it a payment method in Fly's
   dashboard. Unified billing can put it on the personal
   organization's invoice instead, but can't be undone.

   ```sh
   fly orgs create dubbddb-production
   ```

2. Create the apps in it:

   ```sh
   fly apps create dubbddb-production-api --org dubbddb-production
   fly apps create dubbddb-production-web --org dubbddb-production
   fly apps create dubbddb-production-neo4j --org dubbddb-production
   ```

3. Create Postgres 18 on the Developer plan, and attach it to the
   API's app. Attaching sets the app's `DATABASE_URL` secret and
   prints the connection string, password included: keep it in a
   password manager for dumps and restores.

   ```sh
   fly mpg create --name dubbddb-production --org dubbddb-production \
     --region iad --plan Dev-256 --pg-major-version 18
   fly mpg list --org dubbddb-production   # the cluster's ID
   fly mpg attach <cluster-id> --app dubbddb-production-api
   ```

4. Choose a password for Neo4j, of at least 8 characters, and keep it
   in a password manager. Give it to both apps through standard input,
   so it never appears on a command line:

   ```sh
   read -rs NEO4J_PASSWORD
   printf 'NEO4J_AUTH=neo4j/%s\n' "$NEO4J_PASSWORD" |
     fly secrets import --stage --app dubbddb-production-neo4j
   printf 'NEO4J_PASSWORD=%s\n' "$NEO4J_PASSWORD" |
     fly secrets import --stage --app dubbddb-production-api
   unset NEO4J_PASSWORD
   ```

5. Give Neo4j a volume, and deploy it:

   ```sh
   fly volumes create neo4j_data --app dubbddb-production-neo4j \
     --region iad --yes
   fly deploy --config infra/fly/production/neo4j.toml --ha=false
   ```

6. Give the API and the web app the secret with which the web server
   passes along the reader it renders a page for. Only the two apps
   use it, so it needs no copy in a password manager:

   ```sh
   secret="$(openssl rand -base64 32)"
   printf 'READER_FORWARDING_SECRET=%s\n' "$secret" |
     fly secrets import --stage --app dubbddb-production-api
   printf 'READER_FORWARDING_SECRET=%s\n' "$secret" |
     fly secrets import --stage --app dubbddb-production-web
   unset secret
   ```

7. Give the API what accounts need
   ([ADR 0016](../decisions/0016-accounts-and-sign-in.md) and
   [ADR 0024](../decisions/0024-mail-codes-and-invitation-links.md)).
   `infra/fly/production/api.toml` names the rest, and the API won't
   start without these:

   - The secret that signs sessions. Only the API uses it, so it needs
     no copy in a password manager. Changing it signs everyone out.
   - An SMTP token for `no-reply@dubbddb.com`, one of dubbddb.com's
     addresses in Proton Mail. In Proton Mail's settings for IMAP and
     SMTP, generate a token for that address, named for production:
     Proton shows it once, and each environment has its own, so one
     can be revoked alone.
   - An OAuth app at GitHub and one at Discord, production's own,
     calling back to the web app's page,
     `https://dubbddb.com/sign-in/callback/github`, or
     `/sign-in/callback/discord`
     ([ADR 0025](../decisions/0025-a-provider-sends-people-back-to-a-page-that-posts.md)),
     as [the local recipe](local-development.md#accounts) describes.
     Give each one's id and secret.

   ```sh
   secret="$(openssl rand -base64 32)"
   printf 'AUTH_SECRET=%s\n' "$secret" |
     fly secrets import --stage --app dubbddb-production-api
   unset secret
   for name in SMTP_PASSWORD GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET \
     DISCORD_CLIENT_ID DISCORD_CLIENT_SECRET; do
     printf '%s: ' "$name"
     read -rs value
     printf '\n%s=%s\n' "$name" "$value" |
       fly secrets import --stage --app dubbddb-production-api
   done
   unset value
   ```

8. Give each app its addresses, and ask Fly for the certificates:

   ```sh
   fly ips allocate-v4 --shared --app dubbddb-production-web
   fly ips allocate-v6 --app dubbddb-production-web
   fly ips allocate-v4 --shared --app dubbddb-production-api
   fly ips allocate-v6 --app dubbddb-production-api
   fly certs add dubbddb.com --app dubbddb-production-web
   fly certs add www.dubbddb.com --app dubbddb-production-web
   fly certs add api.dubbddb.com --app dubbddb-production-api
   fly ips list --app dubbddb-production-web
   fly ips list --app dubbddb-production-api
   ```

   Safari caps the cookies of `api.dubbddb.com` at 7 days if it
   answers from an address unlike `dubbddb.com`'s: check that the two
   apps' IPv4 addresses share their first two numbers, and their IPv6
   addresses their first four groups. In dubbddb.com's DNS, give
   `dubbddb.com` and `www.dubbddb.com` A and AAAA records for the web
   app's addresses, and `api.dubbddb.com` A and AAAA records for the
   API's, never a CNAME
   ([ADR 0016](../decisions/0016-accounts-and-sign-in.md)). Fly issues
   the certificates once the records resolve, which
   `fly certs check <hostname> --app <app>` reports.

9. In the repository's settings on GitHub, under **Environments**,
   create `production`. Under its deployment branches and tags, choose
   selected branches and tags, and add the tag rule `v*` alone. Add a
   deploy token for each app as an environment secret. Each token goes
   straight from `fly` to `gh`, and lasts a year, like staging's:

   ```sh
   fly tokens create deploy --app dubbddb-production-api --expiry 8760h |
     gh secret set FLY_DEPLOY_TOKEN_API --env production
   fly tokens create deploy --app dubbddb-production-web --expiry 8760h |
     gh secret set FLY_DEPLOY_TOKEN_WEB --env production
   ```

10. Keep release tags from being moved or deleted, with a ruleset that
    nobody bypasses:

```sh
gh api repos/iangoodnight/dubbddb/rulesets --method POST --input - <<'EOF'
{
  "name": "release tags",
  "target": "tag",
  "enforcement": "active",
  "conditions": {
    "ref_name": { "include": ["refs/tags/v*"], "exclude": [] }
  },
  "rules": [{ "type": "update" }, { "type": "deletion" }]
}
EOF
```

11. Publish a release, as CONTRIBUTING's release steps say, which
    deploys production for the first time. Then give the API and the
    web app their second machine, which starts under load or when the
    first's host fails, and stops again when idle:

    ```sh
    fly scale count api=2 --app dubbddb-production-api --yes
    fly scale count 2 --app dubbddb-production-web --yes
    ```

    Later deploys keep these counts. Check that `https://dubbddb.com`
    serves the web app, that `https://www.dubbddb.com` redirects to
    it, and that `https://api.dubbddb.com/health` reports both
    databases up.

## Deploying

Publishing a GitHub Release deploys it. The `deploy-production` job
first checks the release's tag: an annotated tag whose signature
GitHub has verified, naming a commit that `main` holds. Then it builds
both images from the tag and deploys the API and then the web app.
Before it updates a machine, the API's deploy runs its release
command, the Postgres migrations, on a machine of its own. If they
fail, the deploy stops, and the machines already running keep serving.

Before publishing a release, take a dump (see Backups). If its deploy
fails, fix the cause and re-run the failed job from the release's run
in the Actions tab. A fix in the code goes out as a new patch release.

Each migration leaves the schema working for the release before it
(`packages/db/migrations/README.md`), since the running release meets
the new schema first.

## Backups

Two kinds, until Postgres moves to the Basic plan before the release
candidate:

- **The plan's daily backup,** kept for a day. List the backups, and
  restore one into a new cluster, which leaves production's alone:

  ```sh
  fly mpg backup list <cluster-id> --all
  fly mpg restore <cluster-id> --backup-id <backup-id> \
    --name dubbddb-production-restored
  ```

- **A dump taken by hand,** before each release is published and
  weekly while the beta runs, kept off Fly. It holds account details,
  so encrypt it before it leaves the dump's folder, keep the
  passphrase in a password manager, and delete it after 30 days, as
  the privacy policy (`/privacy`) says. In one terminal:

  ```sh
  fly mpg proxy <cluster-id>
  ```

  In another, with a `pg_dump` from Postgres 18 or later, give it the
  connection string that `fly mpg attach` printed, or that
  `fly ssh console --app dubbddb-production-api --command 'printenv DATABASE_URL'`
  prints. `read -s` keeps it off the screen and out of the shell's
  history, and `sed` points it at the proxy, since its own host
  resolves only inside Fly's network:

  ```sh
  printf 'Connection string: '; read -rs PGURL; echo
  PGURL=$(printf '%s' "$PGURL" | sed -E 's#@[^/]+/#@127.0.0.1:16380/#')
  dump="dubbddb-production-$(date -u +%Y-%m-%dT%H%MZ).dump"
  pg_dump --format=custom --file "$dump" "$PGURL"
  gpg --symmetric --cipher-algo AES256 "$dump" && rm "$dump"
  unset PGURL
  ```

Moving to Basic, for restores to a point in time and ten days of
backups, is a change of plan in Fly's dashboard. It restarts the
cluster's nodes, a short outage, so announce it first.

### Restoring a backup

A restore never touches the cluster it comes from: the daily backup
goes into a new cluster, and a dump into any Postgres 18.

1. Restore into a scratch database. For the daily backup, a new
   cluster, billed while it exists:

   ```sh
   fly mpg backup list <cluster-id> --all
   fly mpg restore <cluster-id> --backup-id <backup-id> \
     --name dubbddb-production-restored
   fly mpg status <restored-cluster-id>   # until it's ready
   ```

   For a dump, a local Postgres from the image that
   `infra/compose.yaml` names. A dump of Fly's Postgres also holds two
   extensions of Fly's, `pg_stat_monitor` and `pgaudit`, and grants to
   Fly's roles, which a stock Postgres doesn't have, so the restore
   leaves them out, and stops at any other error with nothing applied:

   ```sh
   gpg --decrypt dubbddb-production-<time>.dump.gpg > restore.dump
   docker run --detach --name dubbddb-restore --publish 55434:5432 \
     --env POSTGRES_PASSWORD=restore <postgres-image>
   until docker exec dubbddb-restore pg_isready -U postgres -q; do
     sleep 1
   done
   pg_restore --list restore.dump |
     grep -v -E '\b(pg_stat_monitor|pgaudit)\b' > restore.list
   pg_restore --no-owner --no-privileges --use-list restore.list \
     --exit-on-error --single-transaction --dbname \
     'postgresql://postgres:restore@127.0.0.1:55434/postgres' restore.dump
   ```

2. Count each table's rows in the restored database and in the one it
   came from, and compare them. This query counts them exactly:

   ```sql
   select table_name, (xpath('/row/n/text()', query_to_xml(
     format('select count(*) as n from %I.%I', table_schema, table_name),
     false, true, '')))[1]::text::bigint as row_count
   from information_schema.tables
   where table_schema = 'public' and table_type = 'BASE TABLE'
   order by table_name;
   ```

   `fly mpg connect <cluster-id> --command '<query>'` runs it on a
   cluster with the cluster's own credentials; `psql` runs it locally.
   When `fly mpg connect` or `fly ssh console` times out with "tunnel
   unavailable", `fly agent restart` brings the tunnel back.

3. If the restore was a rehearsal, remove the scratch database:
   `fly mpg destroy <restored-cluster-id>`, or
   `docker rm --force dubbddb-restore`, the decrypted dump, and its
   list.

To put a restored cluster in production's place, which hasn't been
rehearsed yet: detach the old cluster from the API's app, attach the
restored one (which sets `DATABASE_URL`), restart the API's machines,
rebuild the graph (see Neo4j), and keep the old cluster until the site
is checked.

## Rolling back

Run the deploy for an earlier release's tag:

```sh
gh workflow run deploy-production.yml --ref v<version>
```

It checks the tag as a release's deploy does, builds that release
again, and deploys it without its release command: the database
already holds every migration it knows, and its migrator refuses the
newer ones. Since each migration leaves the schema working for the
release before it, rolling back one release needs nothing else.

## Accounts

Once a release that serves accounts is deployed, the first admin comes
from an invitation made on an API machine, which prints a link that
makes one admin account within a day. The standby may be stopped, so
name the machine that's running, from
`fly machine list --app dubbddb-production-api`:

```sh
fly ssh console --app dubbddb-production-api --machine <machine-id> \
  --command 'node apps/api/scripts/invite-admin.ts'
```

Open the link, and sign in with a code or a provider. That admin
invites the rest from the web app. Run it again if every admin's
access is lost: the invitation's row, with no account as its inviter,
records that the command made it.

### Sent mail

Proton keeps every message the API sends, staging's included, in the
sent mail of `no-reply@dubbddb.com`, and each is deleted within 30
days
([ADR 0024](../decisions/0024-mail-codes-and-invitation-links.md)).
Every four weeks, in Proton Mail, delete every message in the Sent
folder from that address, and any reply or bounce it received, then
empty the trash. A month can run to 31 days, so four weeks keeps each
message under 30.

## Neo4j

Neo4j holds only a read model. To recreate it from Postgres, run the
rebuild on the worker's machine:

```sh
fly ssh console --app dubbddb-production-api --process-group worker \
  --command 'node packages/graph/scripts/rebuild.ts'
```

CI doesn't deploy Neo4j's app. When Dependabot updates the Neo4j image
in `infra/compose.yaml`, a test fails until both
`infra/fly/staging/neo4j.toml` and `infra/fly/production/neo4j.toml`
name the same image. Once it merges, deploy staging's by hand
(`docs/recipes/staging.md`), and production's the same way:

```sh
fly deploy --config infra/fly/production/neo4j.toml --ha=false
```

If the new version can't read the old data, delete the machine and its
volume, create a new volume, deploy, and rebuild the graph. Fly also
keeps a daily snapshot of the volume for 5 days.

## Logs and checks

```sh
fly logs --app dubbddb-production-api
fly status --app dubbddb-production-api
curl https://api.dubbddb.com/health
```

`/health` reports the release the API runs and whether it reaches both
databases.

## Monitoring

Sentry receives the API's and the web app's errors and the graph
worker's failing jobs, and UptimeRobot checks production every 5
minutes; both email the maintainer
([ADR 0020](../decisions/0020-monitoring.md)). Development, CI, and
the tests have no project key, so they report nothing.

### Setting it up

Once, for staging and production together.

1. In Sentry, create an organization on the free Developer plan, with
   its data stored in the US, which can't change later. Create two
   projects, `dubbddb-api` for Fastify and `dubbddb-web` for TanStack
   Start, named exactly so: the deploys upload the web app's source
   maps to `dubbddb-web` by name. For each, choose error monitoring
   alone, and set up its alerts later, since none of the alert choices
   for a new project covers every new issue. In each project's
   Security & Privacy settings, turn on the option that keeps Sentry
   from storing IP addresses. Then give each project an issue alert
   that emails you when a new issue is created, or when a resolved
   issue changes back to unresolved, so that an error that comes back
   after its fix alerts again.
2. Give both API apps the `dubbddb-api` project's key, its DSN, which
   their next deploy applies:

   ```sh
   fly secrets set --stage SENTRY_DSN='<api-dsn>' --app dubbddb-staging-api
   fly secrets set --stage SENTRY_DSN='<api-dsn>' \
     --app dubbddb-production-api
   ```

3. Give the web app's builds, in both GitHub environments, the
   `dubbddb-web` project's DSN and the organization's slug (the part
   of Sentry's address before `.sentry.io`) as variables, and an
   organization token, which can upload source maps, as a secret.
   Create the token under Settings, Auth Tokens; Sentry shows it only
   once. `gh secret set` asks for it once for each environment, so it
   never appears on a command line:

   ```sh
   for env in staging production; do
     gh variable set SENTRY_DSN_WEB --env "$env" --body '<web-dsn>'
     gh variable set SENTRY_ORG --env "$env" --body '<org-slug>'
     gh secret set SENTRY_AUTH_TOKEN --env "$env"
   done
   ```

4. Once production serves, after its first deploy, create two monitors
   of UptimeRobot's Keyword monitoring type; before then, they would
   alert from the start. A keyword monitor reads the response, so it
   also catches a `/health` that answers but reports a database down,
   which a plain HTTP monitor, checking only the status code, would
   miss. Each checks every 5 minutes and alerts when its keyword is
   missing, emailing you and notifying the app on your phone:

   | Monitor     | URL                              | Keyword         |
   | ----------- | -------------------------------- | --------------- |
   | dubbddb     | `https://dubbddb.com/`           | `dubbddb`       |
   | dubbddb API | `https://api.dubbddb.com/health` | `"status":"ok"` |

   The page that readers get when the web server can't render anything
   leaves the site's name out, so the first check fails on it too.

   UptimeRobot's sign-up asks for a first monitor: give it
   `https://dubbddb.com/`, paused until production serves, and make it
   the first of the two.

### Answering an alert

**A new error in Sentry.** The email's text gives only the event's ID
and its time, in UTC, since Sentry's enhanced privacy is on. The issue
has the project, the environment, the release, the stack trace, the
path, and the browser. Read the logs around it with `fly logs`. On
staging, fix it as any bug. On production, roll back to the release
before if readers can't use the site; otherwise fix it in a patch
release. Once the fix is out, resolve the issue in Sentry, so it
alerts again if it comes back.

**A failing graph job.** The error is in the `dubbddb-api` project,
and its tags name the job's task (`job.task`: `sync_graph` copies one
row into Neo4j, `rebuild_graph` every row), the row it copies
(`job.table` and `job.row`), and the attempt (`job.attempt`).
graphile-worker retries a failed job, each time after a longer wait,
25 times over about four days, and Sentry hears of the first attempt
and the last: `1 of 25` means the job has just started failing, and
`25 of 25` that the worker gave up on it. The worker's log shows every
attempt and its error; find the worker's machine with
`fly machine list --app <app>`, then:

```sh
fly logs --app <app> --machine <worker-machine-id>
```

Fix the cause. A job still being retried then succeeds on its next
attempt, as the log records, and one the worker gave up on runs again
the next time its row changes. Until then, Neo4j has drifted from
Postgres, so rebuild the graph (see Neo4j), which copies every row
again. Once the fix is out, resolve the issue in Sentry.

**A failed check.** Work outward from what failed:

1. `curl https://api.dubbddb.com/health` and open
   `https://dubbddb.com`. `/health` says which database doesn't
   answer.
2. `fly status` and `fly logs` for the app that failed: a machine
   stopped, restarting, or failing its check. A machine that doesn't
   come back takes `fly machine restart <machine-id> --app <app>`; a
   release that broke it, a rollback.
3. Fly itself, at https://status.flyio.net.
4. Postgres, with `fly mpg status <cluster-id>`, and its size and
   connections in Fly's Grafana (`fly dashboard metrics`), against the
   Developer plan's 5 GB and 20 connections.
5. Neo4j, with `fly status --app dubbddb-production-neo4j`. A lost
   graph is rebuilt from Postgres (see Neo4j).

Then file an issue for the cause, with what happened and when.

## Rehearsals

Each procedure is rehearsed before it's needed, and the table records
when.

| Rehearsal                                                                                        | Where      | Last run   |
| ------------------------------------------------------------------------------------------------ | ---------- | ---------- |
| A published release deploys, running its migrations first                                        | Production | 2026-12-19 |
| A deploy run by hand for a release's tag, as a rollback is, runs no migrations and keeps serving | Production | 2026-12-19 |
| A migration made to fail stops the deploy, and the old machines keep serving                     | Staging    | 2026-12-14 |
| A `Fly-Client-IP` header sent to the API is replaced with the sender's address                   | Staging    | 2026-12-14 |
| A test error from the API and from a page in a browser reaches Sentry and emails an alert        | Production | 2026-12-19 |
| A test error from the web server reaches Sentry and emails an alert                              | Staging    | 2026-12-29 |
| A graph job made to fail reaches Sentry and emails an alert                                      | Staging    | not yet    |
| The API, cordoned, fails the uptime check, which alerts                                          | Production | 2026-12-19 |
| The daily backup, restored into a new cluster, matches its row counts                            | Production | 2026-12-19 |
| A dump, restored into a local Postgres, matches its row counts                                   | Production | 2026-12-19 |

Each section below records every run, on staging and in production.

### A deploy and a rollback

A release's deploy runs its migrations, then updates the machines (see
Deploying). A rollback runs the same workflow by hand for an earlier
release's tag, without the migrations (see Rolling back). Running it
for the release already deployed takes the same path, with nothing to
undo:

```sh
gh workflow run deploy-production.yml --ref v<version>
```

While it runs, check `/health` every few seconds: it should keep
answering, and the deploy's log should show no release command.

On 2026-12-19, publishing 0.1.1's release deployed production for the
first time, at `ee3afe7`: the release command ran the migrations on a
machine of its own in 23 seconds, and the API, the worker, and the web
app then started. Run by hand for `v0.1.1` minutes later, the deploy
ran no release command and updated each machine in place, and
`/health` answered `200` to all 27 checks over the two and a half
minutes it took.

### A failing migration

Build staging's running API image again with one more migration, in
`packages/db/migrations/`, that creates a table and then fails:

```ts
import { type Kysely, sql } from 'kysely';

export async function up(database: Kysely<unknown>): Promise<void> {
  await sql`create table rehearsal_marker (id integer)`.execute(
    database,
  );
  await sql`select 1 / 0`.execute(database);
}
```

A Dockerfile of two lines does it: `FROM` the image that
`fly status --app dubbddb-staging-api` names, and `COPY` the migration
into `packages/db/migrations/`. Push it, and deploy it with the
staging config from `main`, while checking `/health` every few
seconds. The deploy should stop at the release command, the machines
should keep their version and serve throughout, and afterward the
database should hold neither the table nor the migration in
`kysely_migration`.

On 2026-12-14, against staging at `02dae93`: the release command
failed with Postgres's division by zero (`22012`), and Fly aborted the
deploy, recording release v13 as failed. Both machines stayed at
version 12, on `02dae93`, and `/health` answered `200` to all 21
checks over the 44 seconds of the deploy. Afterward,
`rehearsal_marker` didn't exist, and `kysely_migration` listed only
`0001-catalog` and `0002-graph-sync`.

### A sent `Fly-Client-IP`

Send four requests to
`https://api.staging.dubbddb.com/v1/people/<a missing id>` over one
connection, with curl's `--next`, which `-w '%{num_connects}'` shows
as 1, then 0. A sender's address can change from one connection to the
next, so requests over separate connections may count as different
readers. Send the second and third with `Fly-Client-IP` set to
documentation addresses, such as `198.51.100.7`, and the fourth with
`dubbddb-reader-address` and a wrong `dubbddb-forwarding-secret`. Each
answer's `x-ratelimit-remaining` should fall by one, since every
request counts against the sender.

On 2026-12-14, against staging at `3a80d49`: `x-ratelimit-remaining`
fell from 298 to 295 over the four requests, so Fly replaced the
`Fly-Client-IP` sent, and the API ignored the address passed without
the secret. Both apps also answered with `X-Robots-Tag: noindex`.

### A test error

First, resolve the issues the last rehearsal's errors opened: one in
the `dubbddb-api` project, and two in `dubbddb-web`, for the web
server and the browser. An error joins the open issue it matches, and
the alerts fire only for a new issue or for a resolved one that comes
back, so an error sent while its issue is open sends no email.

For the API, send one from an API machine, which uses the machine's
own settings. On staging:

```sh
fly ssh console --app dubbddb-staging-api --process-group api \
  --command 'node apps/api/scripts/report-test-error.ts'
```

In production, where the standby may be stopped, name the API machine
that's running, from `fly machine list --app dubbddb-production-api`:

```sh
fly ssh console --app dubbddb-production-api --machine <machine-id> \
  --command 'node apps/api/scripts/report-test-error.ts'
```

For the web server, request an address that Start throws an error at:
the one for its server functions, with no function named. On staging:

```sh
curl -i https://staging.dubbddb.com/_serverFn/
```

In production, the same at `https://dubbddb.com/_serverFn/`. It
answers `500` with the web app's own page, which says "Something went
wrong". An answer in JSON means that Start caught the error itself,
and that nothing was reported. Sentry's SDK leaves out an error that
is the same as the one before it, so a second request to the same
machine reports nothing unless another error came in between or the
machine restarted.

For the browser, open a page, and in its console throw an error that
nothing catches:

```js
setTimeout(() => {
  throw new Error('A test error from the browser.');
});
```

All three should appear in Sentry within a minute, tagged with the
environment and the release, and each should send its email. The
browser's error comes from the console, so its stack trace names no
source file of the app's. The source maps are checked instead where
they're uploaded: in the deploy's log, where Sentry's Vite plugin
reports each upload, and in Sentry, where the `dubbddb-web` project's
Source Maps settings list the release's files.

On 2026-12-15, after #81's merge deployed staging at `baf5347`, the
API's test error and the browser's both reached Sentry, and each sent
its email. The web image's build reported two successful uploads of
its source maps.

On 2026-12-19, in production at 0.1.1: both errors reached Sentry,
tagged `production` and with the release `0.1.1+ee3afe7…`, but each
joined the issue staging's rehearsal had opened and left unresolved.
The alerts then fired only for new issues, so neither sent an email.
With each project's alert also firing for a resolved issue that comes
back, and both issues resolved, the errors sent again at 18:31 UTC
came back, and each sent its email. The browser loaded Sentry's SDK
after the page, and sent nothing to Sentry before the error.

On 2026-12-29, on staging at `03359c8`: the web server's test error
reached Sentry and sent its email.

### A failing graph job

First, resolve the issue the last run's job opened in the
`dubbddb-api` project, as for a test error. Then queue a job made to
fail, from the worker's machine, which uses the machine's own
settings. On staging:

```sh
fly ssh console --app dubbddb-staging-api --process-group worker \
  --command 'node packages/graph/scripts/fail-job.ts'
```

In production, the same with `--app dubbddb-production-api`. The job
names a row that can't exist and gets one attempt, so the worker fails
it at once, reports it, and gives up; the script checks that it
failed, then removes it. The error should reach Sentry within a
minute, tagged with the environment and the release, and with
`job.task` `sync_graph`, `job.table` `person`, `job.row` `rehearsal`,
and `job.attempt` `1 of 1`, and send its email.

### A stopped site

Staging's machines stop when idle and start again on the next request
(`auto_start_machines`), so a stopped machine is no outage: the
monitor's own check starts it again. Instead, cordon the API's
machine, which keeps it running but takes it out of Fly's routing, so
requests get no answer.

Add a monitor in UptimeRobot for
`https://api.staging.dubbddb.com/health`, like production's, and wait
for it to report up. Then cordon the API's machine, whose id
`fly machine list --app dubbddb-staging-api` shows:

```sh
fly machine cordon <machine-id> --app dubbddb-staging-api
```

Wait for the alert, which comes after the next check fails, up to 5
minutes later. Then uncordon the machine, check that `/health` answers
and that the monitor recovers, and delete the monitor, which would
otherwise keep staging's machines from stopping:

```sh
fly machine uncordon <machine-id> --app dubbddb-staging-api
```

Production keeps one machine of each app running, with a standby that
Fly's proxy starts when the running one can't take a request, so
cordoning one machine there only moves requests to the standby. Cordon
every API machine instead, or, as on 2026-12-19, rehearse before the
standbys exist. Production's monitors are already there, so add none
and delete none.

On 2026-12-15, at `baf5347`: a stopped API machine was started again
by the next request, which `/health` answered in 7.2 seconds. Cordoned
at 18:07 UTC, the API stopped answering, and the monitor's next check
failed and emailed an alert. Uncordoned at 18:14, it answered in under
a second, and the monitor recovered.

On 2026-12-19, in production at 0.1.1, before its standbys existed:
the API's one machine, cordoned at 17:39 UTC, stopped answering within
40 seconds, and a request left waiting got Fly's `503` after 36
seconds. The monitor's next check timed out and opened an incident
about six minutes after the API stopped answering, which emailed an
alert and notified the phone. Uncordoned at 17:53, the API answered
within 3 seconds, and the monitor recovered.

### A restore

Restore the latest daily backup into a new cluster, and a dump into a
local Postgres, as Restoring a backup says, compare each one's row
counts with those of the database it came from, and remove both. A
restored cluster has credentials of its own, so query it with
`fly mpg connect`, not with the source's connection string.

On 2026-12-15, staging's backup of 00:02 UTC that day went into a new
cluster, ready about two minutes after the restore began. Its ten
tables held the same rows as staging's (10 people, 9 characters, 9
productions, 4 works, 22 credits and their 22 citations, 6 sources, 6
aliases, and the migrations' 3), and the cluster was then destroyed.

The same day, a dump of staging, taken through the proxy with
`pg_dump` 19 and encrypted, went into a local Postgres 18. Restored as
this recipe first said, it failed on Fly's two extensions and on
grants to Fly's roles. Restored with those left out, it ran with no
error, and its ten tables held the same rows as staging's. The dump,
the container, and the restored data were then removed.

On 2026-12-19, production's backup of 17:13 UTC, which Fly took half a
minute after 0.1.1's migrations ran, went into a new cluster, ready in
under two minutes. Its ten tables held the same rows as production's:
none in the catalog's eight, since production starts empty, and the
migrations' 3. The cluster was then destroyed.

The same day, a dump of production, taken at 17:58 UTC through the
proxy with `pg_dump` 19 and encrypted, went into a local Postgres 18
as Restoring a backup says. It ran with no error, and its ten tables
held the same rows as production's. The container and the decrypted
copy were then removed.
