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

7. Give each app its addresses, and ask Fly for the certificates:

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

8. In the repository's settings on GitHub, under **Environments**,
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

9. Keep release tags from being moved or deleted, with a ruleset that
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

10. Publish a release, as CONTRIBUTING's release steps say, which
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
  passphrase in a password manager, and keep it no longer than the
  privacy policy says. In one terminal:

  ```sh
  fly mpg proxy <cluster-id>
  ```

  In another, with a `pg_dump` from Postgres 18 or later, and the
  user, password, and database from the connection string that
  `fly mpg attach` printed:

  ```sh
  dump="dubbddb-production-$(date -u +%Y-%m-%dT%H%MZ).dump"
  pg_dump --format=custom --file "$dump" \
    'postgresql://<user>:<password>@127.0.0.1:16380/<database>'
  gpg --symmetric --cipher-algo AES256 "$dump" && rm "$dump"
  ```

Moving to Basic, for restores to a point in time and ten days of
backups, is a change of plan in Fly's dashboard. It restarts the
cluster's nodes, a short outage, so announce it first.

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

## Rehearsals

Each procedure is rehearsed before it's needed, and the table records
when.

| Rehearsal                                                                               | Last run   |
| --------------------------------------------------------------------------------------- | ---------- |
| A migration made to fail on staging stops the deploy, and the old machines keep serving | 2026-12-14 |
| A `Fly-Client-IP` header sent to staging is replaced with the sender's address          | not yet    |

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
