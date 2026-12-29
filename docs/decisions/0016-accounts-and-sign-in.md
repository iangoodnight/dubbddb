# 0016. Better Auth in the API signs people in by GitHub, Discord, or an emailed code

- Status: accepted, its email provider, its rule that an account adds
  sign-in by email on purpose, and its emailed invitations superseded
  by [0024](0024-mail-codes-and-invitation-links.md), and its decision
  against anti-forgery tokens by
  [0028](0028-a-csrf-token-computed-from-the-session.md)
- Date: 2026-12-12

## Context

From the curators' beta on, people sign in to propose edits, review
them, and look after the curators. Edits, reviews, and history record
which account did what, and roles decide who may review. The plan of
2026-12-02 chose Better Auth, sign-in through GitHub, Discord, or an
email address, four roles (contributor, trusted, moderator, and
admin), and a command that makes the first admin. This ADR settles how
they work.

Earlier decisions shape it:

- The API owns the data, and the web server never connects to a
  database ([ADR 0009](0009-server-rendered-web-app.md)). The web
  server calls the API while it renders a page.
- Reads of the catalog and the graph never depend on the session, so a
  CDN can cache them ([ADR 0005](0005-http-api-conventions.md)). ADR
  0005 also left to this ADR how a `401` names its authentication
  scheme.
- Every account agrees to CC0 1.0 before its first edit, and a sign-in
  through GitHub or Discord creates an account without a signup form,
  so this ADR places the agreement's step
  ([ADR 0015](0015-contributed-data-under-cc0.md)).
- The beta is by invitation, and signups open to everyone with the
  release candidate.
- Staging runs on Fly.io's `fly.dev` addresses
  ([ADR 0013](0013-staging-on-fly.md)). `fly.dev` is on the Public
  Suffix List, so to a browser `dubbddb-staging-web.fly.dev` and
  `dubbddb-staging-api.fly.dev` are different sites, and no cookie can
  be shared between them. Production will run at `dubbddb.com`.

The security review before the public launch checks the site against
the OWASP Application Security Verification Standard (ASVS) 5.0 at
level 1, so this ADR aims there and notes where it reaches further.

Better Auth is a TypeScript library that runs inside an app's own
server and keeps its data in the app's own database. Version 1.7 is
its stable line, at 1.7.30 on 2026-12-07. It works with Fastify and
with Kysely, and adds features through plugins: roles and suspension
in its admin plugin, sign-in by emailed code, captchas, and many more.
It has had 49 security advisories since December 2024, most of them in
plugins this ADR leaves off: single sign-on, SCIM, its OAuth provider,
organizations, API keys, and its Stripe, Expo, and Electron packages.
Its team took over Auth.js in September 2025, and joined Vercel in
July 2026.

## Decision

### Better Auth, in the API

- **The API runs Better Auth 1.7** with its core, its admin plugin,
  and its email OTP plugin. Its captcha plugin joins with the bot
  check at signup
  ([#53](https://github.com/iangoodnight/dubbddb/issues/53)). Its
  password sign-in stays off, and so do its other plugins, such as
  sign-in links, organizations, single sign-on, and API keys.
- **Its routes sit at `/auth/*` on the API, outside `/v1`.** They keep
  Better Auth's own requests and responses, which the web app reaches
  through Better Auth's client. The HTTP API conventions and
  `openapi.json` cover `/v1` alone. Every response from `/auth/*` is
  `no-store`.

### Signing in

- **People sign in with GitHub, Discord, or a code sent by email.**
  There are no passwords and no sign-in links.
- **A code is 8 digits,** valid for 10 minutes, and spent by three
  wrong tries. It works once and is stored as a hash. Requests for
  codes are rate limited per address and per reader.
- **GitHub and Discord are asked for the least they offer:** GitHub's
  `user:email` scope, and Discord's `identify` and `email`. dubbddb
  keeps the provider, the person's user id there, their name, and
  their email address. It doesn't keep the provider's access or
  refresh tokens, or the person's picture. A sign-in through a
  provider that hasn't verified the person's email address is refused,
  so every account's address is verified.
- **Accounts link only on purpose.** A signed-in person adds GitHub,
  Discord, or an email address from their account page. A sign-in
  through a provider whose email address belongs to another account
  doesn't join the two: it's refused, with a message that says how to
  link them. Each provider's accounts are told apart by their user id
  there (ASVS 6.8.1).
- **A first sign-in creates the account,** through an invitation
  during the beta (below). The web app then asks for the license
  agreement of ADR 0015 as a step of its own, whatever the method. An
  account that leaves without agreeing can read but not edit, and the
  editor asks again. The API refuses an edit from an account that
  hasn't agreed to the license in force.

### Sessions

- **A session is a row in Postgres,** named by a random token in a
  cookie. The API reads the row on every request that needs a session.
  No session data is cached in a cookie, no session is stateless, and
  no store besides Postgres holds one. Signing out, suspending an
  account, and deleting it end its sessions at once (ASVS 7.4.1 and
  7.4.2).
- **A session ends after 30 days without use.** While it's used, its
  end moves forward once a day. The account page lists the account's
  sessions, with the browser and the address each began from, and ends
  any or all of them. Expired sessions and codes are deleted.
- **Better Auth's tables are in the catalog's database,** made by
  migrations in `packages/db/migrations` like every other table, with
  snake_case names ([ADR 0008](0008-name-casing.md)) and UUID keys.
  Better Auth reaches them through `@dubbddb/db`'s connection pool. A
  test compares the schema Better Auth expects with the migrated
  database, so an upgrade that changes it fails until a migration
  lands.

### Hostnames and the cookie

- **The web app and the API are hosts of one site:** `dubbddb.com` and
  `api.dubbddb.com` in production, `staging.dubbddb.com` and
  `api.staging.dubbddb.com` on staging, and `localhost`, on two ports,
  in development and the tests. Staging moves off `fly.dev` before
  sign-in reaches it
  ([#45](https://github.com/iangoodnight/dubbddb/issues/45)).
- **The session cookie belongs to the API's host alone:** no `Domain`
  attribute, `Path=/`, `Secure`, `HttpOnly`, and `SameSite=Lax`. Its
  name takes the `__Host-` prefix if Better Auth allows it, and
  `__Secure-` if not (ASVS 3.3.1).
- **The browser calls the API directly.** Requests that need a session
  carry credentials, and the API's CORS accepts them only from the
  origins in `CORS_ORIGINS`. Public reads carry no cookie, since fetch
  leaves cookies off cross-origin requests by default.
- **The API's hostname points at Fly through A and AAAA records, never
  a CNAME.** Safari caps at 7 days the cookies of a subdomain that
  looks like a disguised third party: one that is a CNAME to another
  site, such as `fly.dev`, or that answers from an address unlike the
  site's. For the same reason, a CDN fronts both hosts or neither.

### Pages

- **The web server never holds a session.** The cookie belongs to the
  API's host, and the web server never reads or forwards one, so every
  page it renders is the same for every reader and stays cacheable.
- **Pages for signed-in people render in the browser:** the editor,
  the review queue, and the account page, through TanStack Start's
  `ssr: false`. On other pages, what depends on the session, such as
  the account menu, fills in after hydration. These pages need neither
  crawlers nor link previews, the reasons ADR 0009 gives for rendering
  on the server.

### Cross-site request forgery

- **The API refuses a request with an unsafe method from another
  site,** as Go 1.25's `http.CrossOriginProtection` does. A request
  whose `Origin` is one of `CORS_ORIGINS`, or the API's own, passes. A
  request with any other `Origin`, or with no `Origin` and a
  `Sec-Fetch-Site` of `same-site` or `cross-site`, is answered with
  `403`. A request with neither header comes from no browser, and
  passes.
- **Writes take JSON bodies only,** `application/json`, or
  `application/merge-patch+json` for `PATCH`, and answer anything else
  with `415`. A form on another site can't send one without the
  preflight that CORS refuses (ASVS 3.5.2).
- **Better Auth checks `Origin`** against the same origins on its own
  routes. There are no anti-forgery tokens.

### Unauthenticated and forbidden

- **A `/v1` route that needs a session answers `401` without one,**
  with the problem code `unauthenticated`. Its challenge uses the
  `Cookie` scheme of an expired Internet-Draft, the one scheme written
  for cookies:
  `WWW-Authenticate: Cookie realm="dubbddb", cookie-name="<name>"`,
  with the session cookie's name.
- **A signed-in account without a permission that a route needs gets
  `403`,** with the problem code `forbidden`.
- As ADR 0005 has it, responses that depend on the session are
  `private`, account and auth responses are `no-store`, and catalog
  and graph routes never read the session.

### Invitations

- **During the beta, an account is made only through an invitation:**
  a link that works once, for 14 days, made by an admin or a
  moderator. Whoever opens it signs in by any method, and the first
  sign-in creates the account and spends the invitation. Better Auth
  runs a check before it creates an account by any method, and the
  check refuses a sign-in that brings no valid invitation.
- **An invitation records** who made it, when, and the account it
  made. Its token is stored as a hash, and it can be revoked until
  it's used. The inviter passes the link on however they like, or has
  it emailed.
- **`SIGNUPS` opens signups:** `invitation`, the default, or `open`,
  set in each environment's Fly config. Production sets `open` with
  the release candidate.

### Roles

Each account has one role, and each role adds to the rights of those
before it. A new account is a contributor.

| Role        | Adds                                                                                                                       |
| ----------- | -------------------------------------------------------------------------------------------------------------------------- |
| contributor | Proposes edits, withdraws its own waiting ones, and follows their status and notes                                         |
| trusted     | Its edits apply at once, recorded and revertible like any other                                                            |
| moderator   | Reviews and reverts others' edits, makes invitations, suspends contributors and trusted editors, grants or removes trusted |
| admin       | Grants or removes moderator and admin, and suspends moderators                                                             |

- **Suspension stands apart from roles.** A suspended account can't
  sign in, and its sessions end at once. An account suspends only
  accounts whose role is below its own.
- **No account can act as another.** No role has the admin plugin's
  impersonation.
- **Routes check permissions, not role names.** Better Auth's access
  control defines each role's permissions, the account's row holds its
  role, and each route declares the permission it needs. A test walks
  the route table (ASVS 8.2.1). What makes an account new, and how
  review works, is for the ADR on edits
  ([#44](https://github.com/iangoodnight/dubbddb/issues/44)).

### The first admin

A command in the API, run on its machine through `fly ssh console`,
prints an invitation link that makes its account an admin, valid for
24 hours. The admin signs up like anyone else, the license step
included. Each run is logged. Only access to the API's Fly machines
can make an admin from nothing.

### Email

Postmark sends the sign-in codes, and any invitations an inviter asks
it to send, through a transactional message stream, from an address at
`dubbddb.com`. Its free plan sends 100 emails a month, and the paid
plan starts before signups open. In development and the tests, a local
mail catcher takes the mail.

### What an account stores, and who receives it

For the privacy policy
([#47](https://github.com/iangoodnight/dubbddb/issues/47)):

- **The account:** its email address, its name, the providers it signs
  in with and its user id at each, its role, any suspension with its
  reason and end, the license it agreed to (`CC0-1.0`) and when, and
  when it was made and changed.
- **Its sessions:** each one's token, when it ends, and the IP address
  and browser it began from, all deleted with the session.
- **Codes and invitations:** codes as hashes, deleted once used or
  expired; invitations with who made them, the accounts they made, and
  the addresses they were emailed to.
- **Rate limits:** counts by IP address or account, kept in Postgres
  for their window, so every machine shares them.
- **Who receives it:** Fly.io hosts all of it. GitHub and Discord
  learn that a person signs in to dubbddb, and send the profile it
  asks for. Postmark receives the addresses it sends to and the
  messages, and keeps them for 45 days. Error monitoring
  ([#46](https://github.com/iangoodnight/dubbddb/issues/46)) and the
  bot check ([#53](https://github.com/iangoodnight/dubbddb/issues/53))
  are added by their own decisions.

## Considered alternatives

- **A hosted identity service,** such as Clerk, Auth0, or WorkOS. Less
  code to run, but accounts and sessions would live with another
  company, its SDK would sit in both apps, its price grows with the
  number of users, and the privacy policy would name one more
  processor.
- **A self-hosted identity server,** such as Keycloak, Ory, or
  Zitadel: one more service to run, upgrade, and secure on Fly, and
  heavy for a site this size.
- **Our own sign-in on small libraries,** as Lucia's guide teaches,
  with Arctic for OAuth. The fewest dependencies, but every flow, from
  OAuth's state to codes and sessions, would be ours to secure and
  test.
- **Auth.js,** whose maintainers are now Better Auth's team. They
  recommend Better Auth for new projects.
- **Sign-in links by email.** One click, but the link spends its token
  when opened, so mail scanners that open links break sign-in, and the
  session lands in whichever browser opens the mail. A critical
  advisory (GHSA-965c-763c-88jm) ran through that plugin's path.
- **Passwords,** alone or beside links. They're familiar and don't
  need the inbox, but they bring eight level-1 requirements of their
  own (ASVS 6.2.1 to 6.2.8), a reset flow by email all the same, and a
  target for credential stuffing. Mixing them with email sign-in had
  an advisory of its own (GHSA-qq9h-g4jm-xgf3).
- **Resend** for email. It sends 3,000 emails a month free against
  Postmark's 100, but names 23 sub-processors, and keeps its data in
  the United States whatever region sends.
- **Amazon SES,** the cheapest at volume. It has no lasting free tier,
  holds new senders in a sandbox until AWS approves them, and leaves
  bounces and complaints to handle.
- **Better Auth's own connection pool and migration tool.** The least
  glue, but a second pool within staging's 20 connections, and tables
  outside the migration history and its guards.
- **Sessions in signed cookies,** stateless or as Better Auth's cookie
  cache. No read per request, but a revoked session would work until
  its cookie expired, as advisory GHSA-fvxx-76fc-893x showed.
  **Sessions in Redis or Valkey** are fast, but another service to
  run, and two advisories were in that path.
- **One origin, with the web server forwarding `/auth` and session
  calls to the API.** Staging could stay on `fly.dev`, the cookie
  could take `__Host-` on the site, and pages could render with the
  session. But the web server would carry every session, the
  forwarding would be security code of our own, and the limits on
  sign-in would count the address it passed along.
- **A cookie for all of `dubbddb.com`,** sent to the web server and
  the API alike. Pages could render with the session without
  forwarding. But every subdomain would get the cookie, including any
  hosted elsewhere later, `__Host-` would be out (ASVS 3.3.3), and
  pages for signed-in readers couldn't be cached.
- **Anti-forgery tokens,** synchronizer or double-submit. They work in
  old browsers, but need an endpoint and plumbing through every form
  and request. **SameSite cookies alone** let other subdomains
  through, and ASVS 3.5 asks for a check.
- **Invitations tied to an email address.** Only that person gets in,
  but sign-in fails when their GitHub or Discord address differs, and
  the inviter needs their address first. **An allowlist** in settings
  needs a deploy for each curator and keeps addresses in config. **A
  waitlist** collects addresses from people who may never be let in.
- **Admin addresses in config,** such as Better Auth's `adminUserIds`.
  Nothing to run, but config would grant admin on every deploy, and
  whoever took over the mailbox would be an admin. **A command that
  promotes an existing account** can't run first, since an account
  needs an invitation.
- **Permissions granted one by one,** instead of ordered roles: any
  mix, but more to grant, show, and test. **Only admins granting
  roles:** one gatekeeper, who would approve every trusted editor.

## Consequences

- Pages rendered on the server are the same for every reader, and
  pages that need a session render in the browser. Server rendering
  still covers every page that crawlers and link previews read.
- Staging moves to hostnames under `dubbddb.com` before sign-in
  reaches it: DNS records and certificates, which are the maintainer's
  steps, new values for `CORS_ORIGINS` and `VITE_API_URL`, and OAuth
  apps that call back to the API's host. In development, the web app
  calls the API at `localhost` rather than `127.0.0.1`, which is a
  different site.
- The API reads Postgres on every request that needs a session.
- Better Auth's schema is ours to migrate. An upgrade that changes it
  needs a migration, and the schema test says so.
- Fixes to Better Auth's security need to ship quickly. With few
  plugins, fewer advisories apply, but a fix still waits out the
  workspace's three-day minimum release age unless the maintainer
  makes an exception for that release.
- Better Auth reads the client's address from `X-Forwarded-For` by
  default. In production it reads the header that
  [#45](https://github.com/iangoodnight/dubbddb/issues/45) settles on,
  so its limits count each reader.
- Email sign-in depends on Postmark's delivery, and GitHub and Discord
  don't. Postmark's free plan stops at 100 emails a month, and its
  account is approved by hand. Its DNS records for `dubbddb.com` are
  the maintainer's steps.
- An emailed code is the only factor for accounts that use one. ASVS
  5.0 allows that at level 1: its rule against email as a factor
  (6.3.6) is at level 3, though its chapter on out-of-band
  authentication calls email unsafe. Level 2 asks for multi-factor
  authentication (6.3.3), so a move to level 2 would add passkeys or
  TOTP first.
- Passwords may come later, beside codes. They would take an ADR of
  their own, and bring ASVS 6.2's password requirements with them.
- A leaked invitation lets one stranger in, until it's used, revoked,
  or expired.
- `Cookie` isn't a registered authentication scheme, so a `401` tells
  a client only that it needs to sign in.
- Making an admin from nothing takes access to the API's Fly machines.
- The privacy policy lists what's stored and who receives it, from
  this ADR.

## Links

- [#43](https://github.com/iangoodnight/dubbddb/issues/43): the issue
  this ADR was written under
- [ADR 0005](0005-http-api-conventions.md): public reads that never
  read the session, and the `401` challenge this ADR settles
- [ADR 0008](0008-name-casing.md): snake_case names in Postgres
- [ADR 0009](0009-server-rendered-web-app.md): rendering on the
  server, and what it's for
- [ADR 0013](0013-staging-on-fly.md): staging on Fly.io
- [ADR 0015](0015-contributed-data-under-cc0.md): the license every
  account agrees to
- [Better Auth](https://www.better-auth.com/docs), and its
  [security advisories](https://github.com/better-auth/better-auth/security/advisories)
- [OWASP ASVS 5.0](https://github.com/OWASP/ASVS/tree/v5.0.0/5.0)
- [Public Suffix List](https://publicsuffix.org/list/)
- [WebKit: CNAME cloaking and bounce tracking defense](https://webkit.org/blog/11338/cname-cloaking-and-web-privacy/)
- [Go: `http.CrossOriginProtection`](https://pkg.go.dev/net/http#CrossOriginProtection)
- [draft-broyer-http-cookie-auth-00](https://datatracker.ietf.org/doc/html/draft-broyer-http-cookie-auth-00):
  the `Cookie` authentication scheme
- [Postmark: message streams](https://postmarkapp.com/message-streams)
