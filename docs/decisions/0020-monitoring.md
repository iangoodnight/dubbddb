# 0020. Sentry reports errors, and UptimeRobot checks that production answers

- Status: accepted
- Date: 2026-12-14

## Context

Production opens at 0.1.1, and from 0.2.0 it holds curators' accounts
and edits ([ADR 0019](0019-production-on-fly.md)). The v1 quality bar
asks for it to be operable from its first day: errors reported, with
an alert; an outside check that polls the home page and `/health`
every 5 minutes or more often; and a runbook that says how to answer
an alert. Nobody watches logs, so a failure that alerts nobody goes
unnoticed until a reader mentions it. Until launch, the project's
monthly costs stay as close to nothing as the bar allows.

Fly.io keeps metrics for each organization and shows them in Grafana,
but it sends no alerts, and its health checks only stop routing to a
machine that fails them. The rest has to come from outside.

What each service receives goes into the privacy policy
([#47](https://github.com/iangoodnight/dubbddb/issues/47)), which
[ADR 0016](0016-accounts-and-sign-in.md) left to this decision for
error monitoring. Readers are anonymous. From 0.2.0, curators sign in,
with a session cookie on the API's host. Sentry's JavaScript SDK, at
version 11, collects the user's IP address, cookies, request headers,
and request and response bodies unless each is turned off by name; its
earlier `sendDefaultPii` switch is gone.

The services, as of December 2026:

- **Sentry's free Developer plan:** 5,000 errors a month, one user,
  alerts by email only, 30 days of history, and one uptime monitor
  that checks status codes. Data beyond the quota is dropped. Its Team
  plan, $29 a month, adds users, chat alerts, 90 days, and paid extra
  monitors at $1 each. An organization chooses its data region, the US
  or the EU, once.
- **UptimeRobot's free plan:** 50 monitors, each checked every 5
  minutes, that can look for a keyword in the response; alerts by
  email, phone notification, and Discord. Since mid-2026, its terms
  allow the free plan for any use.
- **The web app's pages** start with about 36 kB of script for a
  person's page. Sentry's browser SDK, for errors alone, is about 32
  kB more, gzipped.

## Decision

### Errors

- **Sentry, in an organization of dubbddb's own on the free Developer
  plan,** in the US region, where production's data already lives. It
  has two projects, `dubbddb-api` and `dubbddb-web`.
- **Each app reports only when its project's key is set.** Staging and
  production set it, and development, CI, and the tests don't, so they
  send nothing.
- **Staging and production both report,** each event tagged with its
  environment and its release (the version and the commit), and both
  alert. Every merge reaches staging first, so an error can surface
  there before a release carries it.
- **Errors only:** no tracing, no session replay, no logs, and no
  profiling.
- **Only unexpected errors:** the API reports what it answers with a
  `5xx`. The web app reports what stops a page from rendering, apart
  from a missing entry and the reader's own rate limit (a request the
  API refuses as invalid points to a bug in the web app), errors that
  escape the server's rendering, and errors the browser doesn't catch.
  A page that fails on the server is reported once, from the browser,
  as it shows the error page.

### What Sentry receives

- **Nothing that identifies a reader.** The SDK's `dataCollection` is
  set to leave out user information, cookies, headers, request and
  response bodies, and query strings, and each project is told not to
  store IP addresses. An event carries the error, its stack trace, the
  page's or route's path, the browser and system from the user agent,
  and the environment and release.
- **From 0.2.0, an account's id** on the errors of a signed-in
  request, so one curator's repeated error reads as one person's;
  never the account's email address or public name.

### Where the SDK runs

- **Behind each app's seam, `src/lib/monitoring`**
  ([ADR 0018](0018-tests-beside-code-and-libraries-behind-seams.md)):
  `@sentry/node` in the API, set up before the Fastify app is built,
  and `@sentry/tanstackstart-react` in the web app.
- **In the browser, the SDK loads after the page.** It arrives as a
  chunk of its own once the page has loaded, and a small handler holds
  any error thrown before then and passes it on. The SDK's 32 kB stays
  out of every page's first load.
- **Source maps:** CI's deploy jobs build the web app with Sentry's
  plugin, which uploads its source maps for the release with a token
  in the `staging` and `production` environments. The maps are never
  served. The API runs its TypeScript source, so its stack traces
  already point at source lines.

### Uptime

- **UptimeRobot's free plan checks production every 5 minutes:**
  `https://dubbddb.com/` for the site's name in the page, and
  `https://api.dubbddb.com/health` for `"status":"ok"` in its body. A
  page that answers `200` with an error in it fails the check.
- **Staging has no monitor,** whose checks would keep its machines
  from stopping, except while its outage is rehearsed.

### Alerts

- **Email to the maintainer** for every new error in either project
  and every failed check, with UptimeRobot's phone notification as
  well. `docs/recipes/production.md` says how to answer each.

## Considered alternatives

- **The Team organization of another of the maintainer's projects.**
  About $2 a month for two more uptime monitors, with chat alerts and
  90 days of history. But dubbddb's data and members would mix with
  another project's.
- **Sentry's sponsorship for open-source projects.** Business features
  at no cost, but its eligibility is a judgment call ("a strong open
  source project"), worth asking for once dubbddb has public use.
- **Sentry's uptime monitor.** One vendor for both, but the free plan
  runs one monitor where the bar needs two, and it checks only the
  status code.
- **Better Stack's free plan.** Ten monitors every 3 minutes, but it
  is offered "for personal use".
- **Upptime, on GitHub Actions.** Free, with a status page, but
  scheduled runs can be delayed or dropped, and it commits its history
  to a public repository.
- **Self-hosted GlitchTip or Uptime Kuma on Fly.** Nothing leaves our
  hosting, but each is a machine and a database to run and update, and
  a monitor inside Fly can't see Fly fail.
- **The SDK's defaults.** The richest reports, but IP addresses and,
  from 0.2.0, session cookies would go to Sentry, and the privacy
  policy would have to list them.
- **The SDK in every page's first script.** Sentry's documented setup,
  but it adds 32 kB to the first load of every page.
- **Sentry's Loader Script.** A tiny stub that fetches the SDK only
  when an error happens, but each page view fetches the stub from
  Sentry, which would then see every reader's address.
- **Production only.** Saves quota, but Sentry would first run in
  production, and the rehearsals need staging.

## Consequences

- Monitoring costs nothing a month.
- Past 5,000 errors in a month, Sentry drops the rest until the month
  turns. A burst on staging uses the same quota as production. The
  quota, the single user, email-only alerts, and 30 days of history
  are the free plan's limits; moving to Team lifts them.
- The data region can't change. Moving it would mean a new
  organization.
- The privacy policy lists Sentry (its subprocessors include AWS,
  Google Cloud, and Cloudflare) as receiving error reports with the
  path, the user agent, and, from 0.2.0, an account's id, and
  UptimeRobot as receiving nothing about readers.
- Errors thrown before the SDK loads are held and sent once it does;
  an error that ends the page before then is lost.
- The graph worker reports nothing yet. A job that keeps failing shows
  only in its logs, and `graph:rebuild` brings the graph back; its
  failures reaching Sentry is work of its own.
- UptimeRobot's free plan has changed its terms before; if it changes
  them again, the two monitors move to another service.
- Fly's Grafana (`fly-metrics.net`) shows Postgres's size and
  connections against the Developer plan's 5 GB and 20, read by hand
  when answering an alert or before a release.

## Links

- [#46](https://github.com/iangoodnight/dubbddb/issues/46): the issue
  this ADR was written under
- [`docs/recipes/production.md`](../recipes/production.md): answering
  an alert, and restoring a backup
- [ADR 0016](0016-accounts-and-sign-in.md): what an account stores
- [ADR 0019](0019-production-on-fly.md): production on Fly.io
- [Sentry: pricing](https://sentry.io/pricing/)
- [Sentry: data storage location](https://docs.sentry.io/organization/data-storage-location/)
- [Sentry: server-side scrubbing](https://docs.sentry.io/security-legal-pii/scrubbing/server-side-scrubbing/)
- [Sentry JavaScript SDK: migrating to version 11](https://github.com/getsentry/sentry-javascript/blob/develop/MIGRATION.md)
- [UptimeRobot: pricing](https://uptimerobot.com/pricing/)
- [Fly.io: metrics](https://docs.fly.io/monitoring/metrics)
