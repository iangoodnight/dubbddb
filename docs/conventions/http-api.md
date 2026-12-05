# HTTP API conventions

The API follows the HTTP RFCs as written: RFC 9110 for semantics, RFC 9111 for
caching, RFC 5789 and RFC 7396 for `PATCH`, and RFC 9457 for errors. Where they
leave a choice, this page makes it, as
[ADR 0005](../decisions/0005-http-api-conventions.md) decided. A route that
breaks one of these rules has a bug.

`apps/api/src/conventions.ts` applies the rules that every route shares, and the
API's tests walk the route table, so a new route follows them without extra
work.

## URLs

- Resources live under `/v1`. `/health`, which monitors poll, sits outside it.
- Paths are nouns, collections are plural, and paths stay shallow:
  `/v1/people/{id}`, not a chain of parents.
- Path segments are lowercase, with hyphens between words.
- Ids are the catalog's UUIDs.

## Bodies

- JSON, with camelCase member names
  ([ADR 0008](../decisions/0008-name-casing.md)).
- A Zod schema in `@dubbddb/contracts` defines every request and response
  ([ADR 0004](../decisions/0004-shared-zod-contracts.md)), and the route
  validates against it.
- Data only, never UI text. Errors carry codes that the web app turns into
  messages ([ADR 0006](../decisions/0006-internationalization.md)).
- Dates and times are ISO 8601 strings in UTC.
- A member with no value is left out rather than sent as `null`.

## Methods

- `HEAD` works wherever `GET` does, and `OPTIONS` works on every path that some
  route answers, with `204` and `Allow`.
- A method that a path doesn't support gets `405`, with `Allow`.
- `PATCH` accepts JSON Merge Patch (`application/merge-patch+json`) only,
  advertises it in `Accept-Patch`, and answers anything else with `415`. In a
  patch, `null` clears a nullable member. `null` for a required member, or a
  member the resource doesn't have, is a `422`.
- Work that isn't idempotent is a `POST` to a noun, such as
  `/v1/auth/password-reset`. `DELETE` carries no content.

## Caching

- Every `GET` route declares the `Cache-Control` of its successful responses, as
  `config.cacheControl`. The API refuses to start with a `GET` route that
  doesn't.
- Reads of the catalog and the graph never depend on the session. They're
  `public`, with a lifetime chosen per route, so a CDN can store them. Responses
  that depend on the session are `private`, and account and auth responses are
  `no-store`.
- Errors, and anything else that isn't a successful read, are `no-store`.
- Every successful `GET` and `HEAD` carries a strong `ETag`, the SHA-256 of its
  body. A request whose `If-None-Match` matches it gets `304 Not Modified`, with
  the same `ETag` and `Cache-Control`. No `Last-Modified` is sent.
- Writes compare `If-Match` and `If-None-Match` with the same hash of the
  current representation, and answer `412` when the condition fails.

## Errors

Every error is `application/problem+json` (RFC 9457), with these members:

| Member     | Holds                                                          |
| ---------- | -------------------------------------------------------------- |
| `type`     | The problem type's URI, a path such as `/problems/not-found`   |
| `title`    | A summary of the problem type, the same every time             |
| `status`   | The HTTP status code                                           |
| `detail`   | What went wrong this time, for a developer                     |
| `code`     | The stable code that clients act on                            |
| `instance` | `urn:uuid:` and the request's id, which the logs carry as well |

`title` and `detail` are English and meant for developers. The web app shows its
own message for each `code`. The problem types so far:

| `code`               | Status | When                                                                  |
| -------------------- | ------ | --------------------------------------------------------------------- |
| `invalid_request`    | 400    | The request fails its schema, or is malformed in another way          |
| `not_found`          | 404    | No route matches the path, or nothing has the id in it                |
| `method_not_allowed` | 405    | The path doesn't answer the method. `Allow` lists the ones it does.   |
| `rate_limited`       | 429    | The client has used its rate limit. `Retry-After` says when to retry. |
| `internal_error`     | 500    | Something unexpected failed. Its message stays in the logs.           |
| `unavailable`        | 503    | The API is shedding load. `Retry-After` says when to retry.           |

`@dubbddb/contracts` holds the codes, with each one's status and title. A new
kind of problem adds a code there and a row here.

## The OpenAPI document

`apps/api/openapi.json` describes the API in OpenAPI 3.1, for consumers and
rendered docs. It's generated from the routes' Zod schemas, as
[ADR 0004](../decisions/0004-shared-zod-contracts.md) decided, and committed, so
a change to the API shows up in review. A test fails until `pnpm api:openapi`
has regenerated it.

[Redocly CLI](https://redocly.com/docs/cli/) lints the document with every one
of its built-in rules, plus custom rules for the conventions on this page.
`apps/api/redocly.yaml` lists the few rules that are configured or off, and why.
`pnpm lint` and `pnpm check` run it, and so does the pre-commit hook when the
document changes.

- Every operation has an `operationId` in camelCase, a `summary`, a
  `description`, and one tag from the list in `apps/api/src/openapi.ts`.
- Every response has a description. A route documents its responses as OpenAPI
  response objects, with `jsonResponse()` for a JSON body.
- A route lists the errors particular to it, such as a `404` for an id it
  doesn't know, and spreads `problemResponses` into the rest: problem details
  for any other `4XX` or `5XX`.
- A schema that clients would refer to by name gets one in PascalCase with
  `.meta({ id })` in `@dubbddb/contracts`, such as `Problem`. Members are
  camelCase, and each scalar member gets a description and an example with
  `.meta({ description, examples })`. Redocly checks each example against its
  schema.
- No operation needs credentials yet, which the document states with an empty
  `security`. Its only server so far is the local one.
- The document's version is the API's, the version `GET /health` reports.

## Cross-origin requests

Pages from the origins in `CORS_ORIGINS` may call the API. A preflight learns
the path's methods and the request headers `Content-Type`, `If-Match`, and
`If-None-Match`, and the browser may reuse it for ten minutes. Responses expose
`ETag` and `Retry-After` to those pages.

## Limits

- Each client may make 300 requests a minute. `/health` is exempt.
- When the event loop falls behind, the API sheds load with `503 unavailable`
  until it catches up.

## Request ids

Every request gets a random UUID. Its log lines carry it, and so does any
problem's `instance`, so a reported error leads to its logs. The API never takes
an id from a request header.
