# Staging

Staging runs the tip of `main` on Fly.io, with fictional data
([ADR 0013](../decisions/0013-staging-on-fly.md)). CI deploys it after
every push to `main` once the checks pass. This page covers setting it
up, deploying by hand, loading data, and rolling back.

| What                | Where                                                                    |
| ------------------- | ------------------------------------------------------------------------ |
| The web app         | `dubbddb-staging-web`, at https://staging.dubbddb.com                    |
| The API and worker  | `dubbddb-staging-api`, at https://api.staging.dubbddb.com                |
| Neo4j               | `dubbddb-staging-neo4j`, at `dubbddb-staging-neo4j.internal` (private)   |
| Postgres            | Managed Postgres cluster `dubbddb-staging`, reachable only on Fly        |
| Their configuration | [`infra/fly/staging`](../../infra/fly/staging) and the root `Dockerfile` |

The commands below need `flyctl`, signed in with `fly auth login`, and
run from the repository root.

## Setting it up

Once, in this order.

1. Create the apps:

   ```sh
   fly apps create dubbddb-staging-api
   fly apps create dubbddb-staging-web
   fly apps create dubbddb-staging-neo4j
   ```

2. Create Postgres 18 on the Developer plan, whose only connection is
   the direct one that the graph worker needs, and attach it to the
   API's app. Attaching sets the app's `DATABASE_URL` secret and
   prints the connection string, password included: keep it in a
   password manager to load data later.

   ```sh
   fly mpg create --name dubbddb-staging --region iad --plan Dev-256 \
     --pg-major-version 18
   fly mpg list   # the cluster's ID
   fly mpg attach <cluster-id> --app dubbddb-staging-api
   ```

3. Choose a password for Neo4j, of at least 8 characters, and keep it
   in a password manager. Give it to both apps through standard input,
   so it never appears on a command line:

   ```sh
   read -rs NEO4J_PASSWORD
   printf 'NEO4J_AUTH=neo4j/%s\n' "$NEO4J_PASSWORD" |
     fly secrets import --stage --app dubbddb-staging-neo4j
   printf 'NEO4J_PASSWORD=%s\n' "$NEO4J_PASSWORD" |
     fly secrets import --stage --app dubbddb-staging-api
   unset NEO4J_PASSWORD
   ```

   Neo4j reads `NEO4J_AUTH` only when it starts on an empty volume.

4. Give Neo4j a volume, and deploy it:

   ```sh
   fly volumes create neo4j_data --app dubbddb-staging-neo4j \
     --region iad --yes
   fly deploy --config infra/fly/staging/neo4j.toml --ha=false
   ```

5. Give the API and the web app the secret with which the web server
   passes along the reader it renders a page for, so the API's rate
   limit counts each reader
   ([ADR 0019](../decisions/0019-production-on-fly.md)). Only the two
   apps use it, so it needs no copy in a password manager:

   ```sh
   secret="$(openssl rand -base64 32)"
   printf 'READER_FORWARDING_SECRET=%s\n' "$secret" |
     fly secrets import --stage --app dubbddb-staging-api
   printf 'READER_FORWARDING_SECRET=%s\n' "$secret" |
     fly secrets import --stage --app dubbddb-staging-web
   unset secret
   ```

   Run it again to change the secret, and deploy both apps.

6. Give the API what accounts need
   ([ADR 0016](../decisions/0016-accounts-and-sign-in.md) and
   [ADR 0024](../decisions/0024-mail-codes-and-invitation-links.md)).
   `infra/fly/staging/api.toml` names the rest, and the API won't
   start without these:

   - The secret that signs sessions. Only the API uses it, so it needs
     no copy in a password manager. Changing it signs everyone out.
   - An SMTP token for `no-reply@dubbddb.com`, one of dubbddb.com's
     addresses in Proton Mail. In Proton Mail's settings for IMAP and
     SMTP, generate a token for that address, named for staging:
     Proton shows it once, and each environment has its own, so one
     can be revoked alone.
   - An OAuth app at GitHub and one at Discord, staging's own, calling
     back to the web app's page,
     `https://staging.dubbddb.com/sign-in/callback/github`, or
     `/sign-in/callback/discord`
     ([ADR 0025](../decisions/0025-a-provider-sends-people-back-to-a-page-that-posts.md)),
     as [the local recipe](local-development.md#accounts) describes.
     Give each one's id and secret.

   ```sh
   secret="$(openssl rand -base64 32)"
   printf 'AUTH_SECRET=%s\n' "$secret" |
     fly secrets import --stage --app dubbddb-staging-api
   unset secret
   for name in SMTP_PASSWORD GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET \
     DISCORD_CLIENT_ID DISCORD_CLIENT_SECRET; do
     printf '%s: ' "$name"
     read -rs value
     printf '\n%s=%s\n' "$name" "$value" |
       fly secrets import --stage --app dubbddb-staging-api
   done
   unset value
   ```

7. Give each app its hostname. Ask Fly for the certificates, and list
   each app's addresses:

   ```sh
   fly certs add staging.dubbddb.com --app dubbddb-staging-web
   fly certs add api.staging.dubbddb.com --app dubbddb-staging-api
   fly ips list --app dubbddb-staging-web
   fly ips list --app dubbddb-staging-api
   ```

   In dubbddb.com's DNS, give each hostname an A record for its app's
   shared IPv4 address and an AAAA record for its IPv6 address, never
   a CNAME ([ADR 0016](../decisions/0016-accounts-and-sign-in.md)).
   Fly issues the certificates once the records resolve, which
   `fly certs check <hostname> --app <app>` reports.

8. In the repository's settings on GitHub, under **Environments**,
   create `staging`, and limit its deployment branches to `main`. Add
   a deploy token for each app as an environment secret. Each token
   goes straight from `fly` to `gh`, and lasts a year:

   ```sh
   fly tokens create deploy --app dubbddb-staging-api --expiry 8760h |
     gh secret set FLY_DEPLOY_TOKEN_API --env staging
   fly tokens create deploy --app dubbddb-staging-web --expiry 8760h |
     gh secret set FLY_DEPLOY_TOKEN_WEB --env staging
   ```

9. Deploy the API and the web app, by pushing to `main` or by hand, as
   the next section shows. Then load the fixtures, and invite the
   first admin.

## Deploying

CI's `deploy-staging` job (`.github/workflows/ci.yml`) runs after
every push to `main` once `check`, `e2e`, `images`, and `workflows`
pass. It builds the `api` image, pushes it to Fly's registry, and
deploys it, then does the same for the `web` image. Before it updates
a machine, the API's deploy runs its release command, the Postgres
migrations, on a machine of its own. If they fail, the deploy stops,
and the machines already running keep serving.

To deploy by hand, build each image for Fly's x86 machines, tagged
with the commit, then push and deploy it:

```sh
fly auth docker
commit="$(git rev-parse HEAD)"
api="registry.fly.io/dubbddb-staging-api:$commit"
docker build --platform linux/amd64 --target api \
  --build-arg COMMIT_SHA="$commit" --tag "$api" .
docker push "$api"
fly deploy --config infra/fly/staging/api.toml --image "$api" --ha=false
web="registry.fly.io/dubbddb-staging-web:$commit"
docker build --platform linux/amd64 --target web \
  --build-arg VITE_API_URL=https://api.staging.dubbddb.com \
  --tag "$web" .
docker push "$web"
fly deploy --config infra/fly/staging/web.toml --image "$web" --ha=false
```

The API's and the web app's machines stop when no requests come and
start on the next one, so the first page after a quiet spell takes a
few seconds. The worker and Neo4j keep running.

## Loading the fixtures

`pnpm db:fixtures` loads only into a database on the machine it runs
on, so it reaches staging's through a local proxy. In one terminal:

```sh
fly mpg proxy <cluster-id>
```

In another, with the user, password, and database from the connection
string that `fly mpg attach` printed:

```sh
DATABASE_URL='postgresql://<user>:<password>@127.0.0.1:16380/<database>' \
  pnpm db:fixtures
```

Each row it loads queues a job that the worker on Fly runs, so the
graph fills within seconds. A person's page is then at
`https://staging.dubbddb.com/people/<id>`, with an id from the
`person` table. To replace what's there, add `--reset`; it empties the
tables without queueing jobs, so rebuild the graph afterward.

## Accounts

The first admin comes from an invitation made on an API machine, which
prints a link that makes one admin account within a day:

```sh
fly ssh console --app dubbddb-staging-api --process-group api \
  --command 'node apps/api/scripts/invite-admin.ts'
```

Open the link, and sign in with a code or a provider. That admin
invites the rest from the web app. Run it again if every admin's
access is lost. Staging's email goes out through Proton as
production's does, from the same address, so its messages join
production's in the address's sent mail, which
[production's recipe](production.md#sent-mail) empties every four
weeks.

## Neo4j

Neo4j holds only a read model. To recreate it from Postgres, run the
rebuild on the worker's machine:

```sh
fly ssh console --app dubbddb-staging-api --process-group worker \
  --command 'node packages/graph/scripts/rebuild.ts'
```

CI doesn't deploy Neo4j's app. When Dependabot updates the Neo4j image
in `infra/compose.yaml`, a test fails until
`infra/fly/staging/neo4j.toml` names the same image, by its digest
alone (Fly rejects a tag and a digest together), so the pull request
updates both. Once it merges, deploy Neo4j by hand:

```sh
fly deploy --config infra/fly/staging/neo4j.toml --ha=false
```

If the new version can't read the old data, delete the machine and its
volume, create a new volume, deploy, and rebuild the graph.

## Logs and checks

```sh
fly logs --app dubbddb-staging-api
fly status --app dubbddb-staging-api
curl https://api.staging.dubbddb.com/health
```

`/health` reports the commit the API runs and whether it reaches both
databases. Staging reports its errors to Sentry, tagged `staging`, as
production does; [Production](production.md#monitoring) sets up both.

## Rolling back

Deploy an earlier commit's images, tagged in Fly's registry with the
commit's hash. Fly keeps the images that machines run and may delete
the others, so an old one may be gone; then build it again from its
commit, as under Deploying.

```sh
fly deploy --config infra/fly/staging/api.toml \
  --image registry.fly.io/dubbddb-staging-api:<commit> --ha=false
```

Migrations only go forward. An image from before a migration that has
since run fails its release command, since it doesn't know that
migration, so skip the command with `--skip-release-command`. The
older code then runs on the newer schema.
