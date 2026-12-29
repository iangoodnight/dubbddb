# HTTP API conventions

The API follows the HTTP RFCs as written: RFC 9110 for semantics, RFC
9111 for caching, RFC 5789 and RFC 7396 for `PATCH`, and RFC 9457 for
errors. Where they leave a choice, this page makes it, as
[ADR 0005](../decisions/0005-http-api-conventions.md) decided. A route
that breaks one of these rules has a bug.

`apps/api/src/conventions.ts` applies the rules that every route
shares, and the API's tests walk the route table, so a new route
follows them without extra work.

## URLs

- Resources live under `/v1`. `/health`, which monitors poll, sits
  outside it, and so do Better Auth's routes for signing in, under
  `/auth`, which the OpenAPI document leaves out
  ([ADR 0016](../decisions/0016-accounts-and-sign-in.md)). Each of
  them is a route of the API's own, on its own method, so these rules
  hold for them too.
- Paths are nouns, collections are plural, and paths stay shallow:
  `/v1/people/{id}`, not a chain of parents.
- Something that each resource has one of is a singular noun under it,
  such as `/v1/people/{id}/neighborhood`.
- What has an id of its own has a path of its own, even when it's
  listed under something else: `/v1/account/sessions` lists the
  signed-in account's sessions, and `DELETE /v1/sessions/{id}` ends
  one.
- Path segments are lowercase, with hyphens between words.
- Ids are the catalog's UUIDs.

## Bodies

- JSON, with camelCase member names
  ([ADR 0008](../decisions/0008-name-casing.md)).
- A Zod schema in `@dubbddb/contracts` defines every request and
  response ([ADR 0004](../decisions/0004-shared-zod-contracts.md)),
  and the route validates against it.
- Data only, never UI text. Errors carry codes that the web app turns
  into messages
  ([ADR 0006](../decisions/0006-internationalization.md)).
- Dates and times are ISO 8601 strings in UTC.
- A member with no value is left out rather than sent as `null`.
- A request's body is `application/json`, or
  `application/merge-patch+json` for `PATCH`. Any other type gets
  `415 unsupported_media_type`, but at the two routes that finish
  signing in with a provider, which take the form the web app's page
  posts, `application/x-www-form-urlencoded`.
- A route takes only what its schema defines, so nothing a client
  sends is dropped without a word. A body with a member that the
  schema doesn't define gets `422 invalid_body`, and so does any body
  sent to a route that takes none. A query parameter that the schema
  doesn't define gets `400 invalid_request`.
- Two kinds of route take more. Better Auth's, under `/auth`, leave
  their query and body for Better Auth to check, and the form that
  finishes signing in takes any field, since a provider may add its
  own (RFC 6749, section 4.1.2).

## Lists

A list answers an object, never a bare array, so it can gain members
later without breaking its clients. `listSchema()` in
`@dubbddb/contracts` describes it for every list:

```json
{
  "data": [],
  "metadata": {
    "resultset": { "count": 45, "limit": 20, "offset": 20 },
    "links": {
      "previous": "/v1/accounts?limit=20&offset=0",
      "next": "/v1/accounts?limit=20&offset=40"
    }
  }
}
```

- `data` holds the records. `count` is how many the whole list has,
  across its pages, and `offset` how many come before this page's
  first.
- A list that can grow without bound is paged from its first release.
  It takes `limit`, 20 by default and at most 100, and `offset`, 0 by
  default, and answers `400 invalid_request` for a value out of range.
- `links` has the previous and next pages, as paths on the API, each
  left out at its end of the list. A client follows `next` rather than
  build it.
- A list that stays short, such as an account's sessions, takes
  neither parameter and answers whole: the same object, with no
  `limit` and no links.
- A paged list's order ends with the id, so records that tie never
  trade places between pages. A record added while a client reads can
  still repeat one on the next page, and one removed can hide one.

## Methods

- `HEAD` works wherever `GET` does, and `OPTIONS` works on every path
  that some route answers, with `204` and `Allow`.
- A method that a path doesn't support gets `405`, with `Allow`.
- `PATCH` accepts JSON Merge Patch (`application/merge-patch+json`)
  only, advertises it in `Accept-Patch`, and answers anything else
  with `415`. In a patch, `null` clears a nullable member, and an
  empty patch changes nothing. `null` for a member that `null` doesn't
  clear, or a member the resource doesn't have, is
  `422 invalid_patch`, and so is a patch that isn't an object, which
  RFC 7396 would put in place of the whole resource. A value that
  fails its member's schema is `422 invalid_body`, as in any other
  body. The route's body schema says which members a patch may name,
  and which `null` clears, so `PATCH` routes check this without code
  of their own.
- Work that isn't idempotent is a `POST` to a noun, such as
  `/v1/auth/password-reset`. `DELETE` carries no content.
- A `GET` or `HEAD` never makes or changes anything. Signing in with a
  provider, which makes a session, finishes on a `POST` from the web
  app's page, which answers `303 See Other` with the page that shows
  how it went
  ([ADR 0025](../decisions/0025-a-provider-sends-people-back-to-a-page-that-posts.md)).
- Each write answers with the status RFC 9110 gives it. A `PUT` that
  makes its target, such as an account's first agreement to the
  license, answers `201`, and one that replaces it `200` with the
  result, or `204`. A `POST` that makes a resource answers `201`, with
  the new resource in `Location`, which answers `GET`. A `DELETE` of
  something that isn't there answers `404`.

## Access

Every route declares who may use it, as `config.access`: `public`,
`signed-in`, or a permission that some roles have, such as
`{ invitation: ['create'] }`
([ADR 0016](../decisions/0016-accounts-and-sign-in.md)). The API
refuses to start with a route that declares none, and the tests walk
every route's access.

- A request to a route that needs an account, without a session, gets
  `401 unauthenticated`, with
  `WWW-Authenticate: Cookie realm="dubbddb", cookie-name="…"`, which
  names the session cookie. A suspension ends the account's sessions,
  and one that is still there counts as none.
- A signed-in account whose role lacks the route's permission gets
  `403 forbidden`.
- The API checks where a write comes from, then its session's CSRF
  token, as [Cross-origin requests](#cross-origin-requests) says, and
  then the route's access. All three run before the body is read, so a
  request that may not use a route learns that first, whatever it
  sent.
- Better Auth's routes are public, and refuse a request themselves. A
  `401` from one carries the same challenge.

## Caching

- Every `GET` route declares the `Cache-Control` of its successful
  responses, as `config.cacheControl`. The API refuses to start with a
  `GET` route that doesn't.
- Reads of the catalog and the graph never depend on the session.
  They're `public`, with a lifetime chosen per route, so a CDN can
  store them. Responses that depend on the session are `private`, and
  account and auth responses are `no-store`.
- Errors, and anything else that isn't a successful read, are
  `no-store`.
- Every successful `GET` and `HEAD` carries a strong `ETag`, the
  SHA-256 of its body. A read whose `If-None-Match` matches it gets
  `304 Not Modified`, with the same `ETag` and `Cache-Control`. No
  `Last-Modified` is sent.

## Conditional writes

A client can make a write conditional, so that it doesn't undo a
change that the client hasn't seen (RFC 9110, section 13). With
`If-Match` and the `ETag` that the client read, the write goes ahead
only if the resource is still the same. With `If-None-Match: *`, it
goes ahead only if the resource doesn't exist yet. A write whose
condition is false gets `412 precondition_failed`, and changes
nothing.

- A tag is compared with the `ETag` that a `GET` of the write's path
  would send at that moment, which for `POST /v1/invitations` is that
  of the list's first page. `If-Match` compares strongly, so `W/"x"`
  never matches, and `If-None-Match` weakly, so it matches `"x"`.
- A path without a `GET`, such as `/v1/accounts/{id}/suspension`, has
  no tag for a client to hold, so no tag matches there. `*` still asks
  whether the target exists: a `PUT` to that path with
  `If-None-Match: *` suspends only an account that isn't suspended
  yet.
- Conditions are checked last. A request that would fail without them,
  with a `404` or a `422`, say, fails the same way with them. Only
  what the write itself runs into, such as `409 public_name_taken`,
  comes after.
- A header that is neither `*` nor a list of tags, each in double
  quotes, gets `400 invalid_request` where a false condition would get
  `412`. A read ignores such an `If-None-Match`, and answers in full.
- Writes under `/auth` ignore both headers. Each is an action, such as
  signing out, with no resource at its path for a condition to name.
- A route checks the conditions with `checkPreconditions()`, in the
  transaction that writes, once it has locked what it writes to. So of
  two clients that send the same tag at once, one writes, and the
  other gets `412`. The tests send every write under `/v1` a false
  condition, and look for the `412` and for anything that changed.

## Errors

Every error but a [few](#errors-in-other-formats) is
`application/problem+json` (RFC 9457), with these members:

| Member     | Holds                                                          |
| ---------- | -------------------------------------------------------------- |
| `type`     | The problem type's URI, a path such as `/problems/not-found`   |
| `title`    | A summary of the problem type, the same every time             |
| `status`   | The HTTP status code                                           |
| `detail`   | What went wrong this time, for a developer                     |
| `code`     | The stable code that clients act on                            |
| `instance` | `urn:uuid:` and the request's id, which the logs carry as well |

`title` and `detail` are English and meant for developers. The web app
shows its own message for each `code`. The problem types so far:

| `code`                   | Status | When                                                                                |
| ------------------------ | ------ | ----------------------------------------------------------------------------------- |
| `invalid_request`        | 400    | A parameter fails its schema, or the request is malformed in another way            |
| `unauthenticated`        | 401    | The route needs an account, and the request brings no session                       |
| `forbidden`              | 403    | The role doesn't allow it, a write is from another site, or it lacks its CSRF token |
| `not_found`              | 404    | No route matches the path, or nothing has the id in it                              |
| `method_not_allowed`     | 405    | The path doesn't answer the method. `Allow` lists the ones it does.                 |
| `request_timeout`        | 408    | The request took too long to arrive. The client may send it again.                  |
| `public_name_taken`      | 409    | Another account has the public name, whatever its case                              |
| `precondition_failed`    | 412    | A write's `If-Match` or `If-None-Match` is false, so nothing changed                |
| `content_too_large`      | 413    | The body is over the [size limit](#limits). `detail` names the limit.               |
| `unsupported_media_type` | 415    | The body isn't JSON, or a `PATCH` body isn't a merge patch                          |
| `invalid_body`           | 422    | The body parses, but fails its schema, or the route takes none                      |
| `invalid_patch`          | 422    | A merge patch isn't an object, names an unknown member, or clears one that can't be |
| `unusable_invitation`    | 422    | The invitation's token was used, revoked, or has expired, or never named one        |
| `rate_limited`           | 429    | The client has used its rate limit. `Retry-After` says when to retry.               |
| `headers_too_large`      | 431    | The URL and headers reach their [size limit](#limits). `detail` names the limit.    |
| `internal_error`         | 500    | Something unexpected failed. Its message stays in the logs.                         |
| `unavailable`            | 503    | The API is shedding load. `Retry-After` says when to retry.                         |

A body that parses but fails its schema gets `422`, and a parameter
that fails its schema, or a body that is missing or doesn't parse,
gets `400` (RFC 9110, sections 15.5.21 and 15.5.1). So a client can
tell a value to correct in a form from a request that it built wrong.

`@dubbddb/contracts` holds the codes, with each one's status and
title. A new kind of problem adds a code there and a row here.

### Errors before a route

Some requests are refused before the API looks for their route.
`apps/api/src/early-errors.ts` answers them with problem details too,
and closes their connection:

- A path that doesn't decode, such as `/v1/people/%zz`, gets
  `400 invalid_request`. No hook runs for it, so a page from another
  origin can't read the answer.
- A request that Node's HTTP parser refuses, or stops waiting for,
  gets `400 invalid_request`, `431 headers_too_large`, or
  `408 request_timeout`. Node reports a method it doesn't know as it
  does a line that isn't HTTP, so that gets the `400`, where RFC 9110
  has `501` (section 9.1). It doesn't say whether a URL or a header
  was too large either, so a long URL gets the `431`, where RFC 9112
  has `414` (section 3).

### Errors in other formats

- Node itself answers a request without `Host` with `400`, and one
  that expects anything but `100-continue` with `417`. Both have an
  empty body.
- `GET /health` answers `503` with the report that its `200` has,
  which says which database is down.

## The OpenAPI document

`apps/api/openapi.json` describes the API in OpenAPI 3.1, for
consumers and rendered docs. It's generated from the routes' Zod
schemas, as [ADR 0004](../decisions/0004-shared-zod-contracts.md)
decided, and committed, so a change to the API shows up in review. A
test fails until `pnpm api:openapi` has regenerated it.

[Redocly CLI](https://redocly.com/docs/cli/) lints the document with
every one of its built-in rules, plus custom rules for the conventions
on this page. `apps/api/redocly.yaml` lists the few rules that are
configured or off, and why. `pnpm lint` and `pnpm check` run it, and
so does the pre-commit hook when the document changes.

- Every operation has an `operationId` in camelCase, a `summary`, a
  `description`, and one tag from the list in
  `apps/api/src/openapi.ts`.
- Every response has a description. A route documents its responses as
  OpenAPI response objects, with `jsonResponse()` for a JSON body.
- A route lists the errors particular to it with `problemResponse()`,
  such as a `404` for an id it doesn't know, and spreads
  `problemResponses` into the rest: problem details for any other
  `4XX` or `5XX`.
- `describeRoutes()` adds the errors that shared code answers: `401`
  where a route needs a session, `412` on a write, `413` and `422`
  where a route takes a body, `415` on a `PATCH`, `429` unless the
  route is exempt from the limit, and `503`. A route lists one of them
  only when it has more to say, as `GET /health` does of its `503`.
- Responses name the headers that a client acts on: `ETag` on a read's
  `200`, `Location` on a `POST`'s `201`, `WWW-Authenticate` on a
  `401`, `Accept-Patch` on a `PATCH`'s `415`, and `Retry-After` on
  `429` and `503`. `describeRoutes()` adds those too, from each
  route's method, and Redocly requires them.
- Writes name the two request headers that make them
  [conditional](#conditional-writes), `If-Match` and `If-None-Match`,
  which `describeRoutes()` defines once and adds to each.
- A schema that clients would refer to by name gets one in PascalCase
  with `.meta({ id })` in `@dubbddb/contracts`, such as `Problem`.
  Members are camelCase, and each scalar member gets a description and
  an example with `.meta({ description, examples })`. Redocly checks
  each example against its schema.
- A `PATCH` route's body is listed as `application/merge-patch+json`
  alone, the one type it takes.
- Response schemas are open to new members. Zod closes every object in
  a response's schema with `additionalProperties: false`, and the
  document leaves that out, so a client generated from it accepts the
  members that [compatible changes](#compatibility) add. The objects
  in a request's schema stay closed, however deep, as the API refuses
  the members they don't define.
- Each operation states what it needs of the document's two security
  schemes: the session cookie, from the [access](#access) that its
  route declares, and on a write the
  [CSRF token](#cross-origin-requests) along with it. A public read
  needs neither, and a public write takes a request with neither or
  with both.
- The document's servers are production and staging, which both name
  the session cookie `__Host-dubbddb.session`.
- The document's version is the API's, the version `GET /health`
  reports.

## Cross-origin requests

Pages from the origins in `CORS_ORIGINS` may call the API, with
credentials, so the session cookie goes with their requests. A
preflight learns the path's methods and the request headers
`Content-Type`, `If-Match`, `If-None-Match`, and `X-CSRF-Token`, and
the browser may reuse it for ten minutes. Responses expose `ETag`,
`Retry-After`, `X-CSRF-Token`, and `X-Retry-After`, which Better
Auth's limits send, to those pages.

Two checks keep a page on another site from writing with someone's
session. A write is any method but `GET`, `HEAD`, and `OPTIONS`, and
one that fails either check gets `403 forbidden`:

- **Where it comes from,** as Go's `http.CrossOriginProtection`
  decides. A write is refused if its `Origin` isn't one of
  `CORS_ORIGINS`, or if it sends no `Origin` and a `Sec-Fetch-Site` of
  `same-site` or `cross-site`. One with neither header comes from no
  current browser, and passes this check
  ([ADR 0016](../decisions/0016-accounts-and-sign-in.md)).
- **Its session's CSRF token.** A write that brings the session cookie
  sends that session's token in `X-CSRF-Token`
  ([ADR 0028](../decisions/0028-a-csrf-token-computed-from-the-session.md)).
  One without the cookie needs none.

`GET /auth/get-session` sends the token, in a response header of the
same name, to any request that brings the session cookie. It stays the
same for as long as the session lasts. So a page reads it before its
first write, and after each sign-in. After a `403` it reads the token
again, since someone may have signed in from another tab, and repeats
the write once if the token has changed.

The providers' callbacks take no token, as `config.csrfToken: false`
says on their routes. A page posts them as a form, which can't send
the header, and OAuth's `state` protects them instead. A test holds
the exemptions to those two routes.

## Limits

- A request's body may hold 1 MiB (1,048,576 bytes), whatever the
  route. A larger one gets `413 content_too_large`.
- A request's URL and headers have to stay under 16 KiB (16,384 bytes)
  together. Larger ones get `431 headers_too_large`.
- Each client may make 300 requests a minute. `/health` is exempt.
- Signing in, and asking for a sign-in code, allow 3 requests a minute
  from each address, and Better Auth's other routes 100. Each email
  address may be sent 3 codes in 10 minutes, whoever asks. These
  counts live in Postgres, so every API machine shares them, and each
  is deleted once its window has passed. A `429` from one of them
  carries `Retry-After`, as the API's own does.
- Once the event loop has gone a full second without catching up,
  which means without one moment when nothing was waiting to run, the
  API sheds load: every request gets `503 unavailable` until the loop
  catches up
  ([ADR 0027](../decisions/0027-shed-load-when-the-event-loop-is-behind.md)).
  `/health` is exempt, so a busy machine can still pass its checks.

## Request ids

Every request gets a random UUID. Its log lines carry it, and so does
any problem's `instance`, so a reported error leads to its logs. The
API never takes an id from a request header.

## Compatibility

Within `/v1`, the API only grows, so a client written against it keeps
working. These changes may ship at any time:

- New routes, and new methods on existing paths.
- New members in a response body, problem details included, and new
  response headers.
- New values in an enum that the API sends, and new problem codes.
- New kinds of node and edge in a graph, as long as the others still
  say what they did: each credit leads to a person, a character, and a
  production, and each production to its work.
- Requests that accept more: a new optional parameter or member whose
  absence keeps the old behavior, or a looser limit.
- New wording in `title` and `detail`, and a new order of an object's
  members.

Anything else breaks clients:

- Removing or renaming a route, a parameter, a member, a response
  header, an enum value, or a problem code.
- Changing a member's type, format, or meaning, or leaving out a
  member that responses always carried.
- Requests that accept less: a new required parameter or member, or a
  tighter limit.
- A different status or problem code for the same outcome.

From the public launch (1.0.0), a breaking change waits for `/v2`, or
goes through the deprecation policy that
[#15](https://github.com/iangoodnight/dubbddb/issues/15) will set.
Until then, the web app is the only client, and a breaking change may
ship within `/v1` along with the web app's side of it.

A client keeps working across compatible changes if it:

- Ignores members it doesn't know. The OpenAPI document's response
  schemas allow them, and RFC 9457 already asks this of problem
  details.
- Handles an enum value it doesn't know, such as a new kind of alias,
  rather than failing.
- Leaves out of a graph any node or edge of a kind it doesn't know,
  with every edge of such a node.
- Accepts text past the limits that requests have today, such as a
  longer name, since it can come back in a response.
- Falls back on the status for a problem code it doesn't know: a `4XX`
  says the request is at fault, and a `5XX` that the API is.
- Never parses `title` or `detail`.

The web app follows these rules too, since a page loaded before a
deploy keeps calling the API after it. Its API client reads a value or
a kind that it doesn't know as `undefined`, so the types ask each page
what to show instead.
