# syntax=docker/dockerfile:1
# check=error=true

# The images that run dubbddb, built from the repository root, which holds the
# workspace's lockfile:
#
#   docker build --target api --build-arg COMMIT_SHA="$(git rev-parse HEAD)" .
#   docker build --target web --build-arg VITE_API_URL=<the API's address> .
#
# `api` runs the API, the graph worker, and the migrations, and is the same in
# every environment. `web` serves the web app's production build, which carries
# the address of the API it calls. docs/recipes/staging.md covers deploying
# them.
#
# Docker checks this file on every build, and the check=error=true directive
# above makes anything it finds fail the build instead of printing a warning.

# Node 26 on Debian's slim image, pinned to a digest, which a moved tag cannot
# change. Dependabot updates the tag and the digest together.
FROM node:26.15.0-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS node

# The workspace, with pnpm at the version package.json pins and every package
# in the lockfile downloaded to pnpm's store. The download depends on the
# lockfile alone, so Docker reuses it until the lockfile changes. pnpm checks
# each package against the release-age and trust policies in
# pnpm-workspace.yaml, as it does in CI. `pnpm fetch` also links every package
# into node_modules, which an install for one app would keep, so only the store
# stays.
FROM node AS workspace
ENV CI=true \
    NPM_CONFIG_FUND=false \
    NPM_CONFIG_UPDATE_NOTIFIER=false
WORKDIR /workspace
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global \
      "pnpm@$(node --print "require('./package.json').packageManager.split('@')[1]")" \
  && pnpm fetch \
  && rm -r node_modules
COPY . .

# The production dependencies of the API and the packages it uses.
# `--filter-prod` follows only production dependencies between the workspace's
# packages, so the test helpers stay out. No dependency's build script runs:
# pnpm-workspace.yaml allows none.
FROM workspace AS api-dependencies
RUN pnpm install --offline --frozen-lockfile --prod --ignore-scripts \
      --filter-prod @dubbddb/api...

# The API, the graph worker, and the migrations, run from their TypeScript
# source, as in development. The Fly config picks the command for each
# process.
FROM node AS api
ENV NODE_ENV=production \
    HOST=:: \
    PORT=8080
WORKDIR /app
COPY --from=api-dependencies /workspace/package.json ./
COPY --from=api-dependencies /workspace/node_modules/ node_modules/
COPY --from=api-dependencies /workspace/apps/api/ apps/api/
COPY --from=api-dependencies /workspace/packages/contracts/ packages/contracts/
COPY --from=api-dependencies /workspace/packages/db/ packages/db/
COPY --from=api-dependencies /workspace/packages/graph/ packages/graph/
USER node
# The commit the image is built from, which GET /health reports. It changes
# with every commit, so it comes last.
ARG COMMIT_SHA
RUN test -n "${COMMIT_SHA}" \
  || { echo 'Pass the commit: --build-arg COMMIT_SHA="$(git rev-parse HEAD)".' >&2; exit 1; }
ENV COMMIT_SHA=${COMMIT_SHA}
CMD ["node", "apps/api/src/server.ts"]

# The web app's build, for the server and the browser. It carries the address
# of the API it calls, and where it reports errors, so each environment builds
# its own.
FROM workspace AS web-build
ARG VITE_API_URL
# Sentry's project key, environment, and release (ADR 0020). Left out, as in
# pull requests, the app reports nothing.
ARG VITE_SENTRY_DSN
ARG VITE_SENTRY_ENVIRONMENT
ARG VITE_SENTRY_RELEASE
# Where the build uploads its source maps, with the token that CI's deploys
# pass as the secret `sentry_auth_token`, which never reaches a layer. Without
# the token, nothing is uploaded.
ARG SENTRY_ORG
ARG SENTRY_PROJECT
RUN test -n "${VITE_API_URL}" \
  || { echo 'Pass the API address: --build-arg VITE_API_URL=<address>.' >&2; exit 1; }
# The build deletes the source maps once Sentry has them; the check after it
# fails the build if any is left to be served.
RUN --mount=type=secret,id=sentry_auth_token,env=SENTRY_AUTH_TOKEN \
    pnpm install --offline --frozen-lockfile --ignore-scripts \
      --filter @dubbddb/web... \
  && pnpm --filter @dubbddb/web run build \
  && { ! find apps/web/dist -name '*.map' | grep --quiet . \
       || { echo 'The build left source maps to serve.' >&2; exit 1; }; }

# The web app's production dependencies, which its server build imports.
FROM workspace AS web-dependencies
RUN pnpm install --offline --frozen-lockfile --prod --ignore-scripts \
      --filter-prod @dubbddb/web...

# The web app: srvx answers with the build's files for the browser and renders
# every other request with its server build.
FROM node AS web
ENV NODE_ENV=production \
    HOST=:: \
    PORT=8080
WORKDIR /app
COPY --from=web-dependencies /workspace/package.json ./
COPY --from=web-dependencies /workspace/node_modules/ node_modules/
COPY --from=web-dependencies /workspace/packages/contracts/ packages/contracts/
# Its `"type": "module"` makes Node load the server build as an ES module.
COPY --from=web-dependencies /workspace/apps/web/package.json apps/web/
COPY --from=web-dependencies /workspace/apps/web/node_modules/ apps/web/node_modules/
COPY --from=web-build /workspace/apps/web/dist/ apps/web/dist/
WORKDIR /app/apps/web
USER node
CMD ["node", "node_modules/srvx/bin/srvx.mjs", "serve", "--prod", \
     "--entry", "dist/server/server.js", "--static", "../client"]
