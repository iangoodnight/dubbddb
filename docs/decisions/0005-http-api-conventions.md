# 0005. HTTP API conventions: the RFCs as written, with public reads cacheable by CDNs

- Status: accepted
- Date: 2026-12-03

## Context

The API is a public contract, used by the web app now and by outside
clients later ([ADR 0004](0004-shared-zod-contracts.md)). Its status
codes, methods, and headers are as much a part of that contract as its
JSON fields. Generic HTTP clients, proxies, caches, and libraries
already know what the standards say a 201 or a 304 means, so following
them gives every integrator that knowledge for free, and each
departure would need documenting and support.

The RFCs settle most questions but leave some choices to the server,
and they say little about naming URLs or shaping response bodies.
Without written rules, each route makes its own reasonable-looking
choice, and review has nothing to hold them to.

Most of dubbddb's traffic will be anonymous reads of a public catalog,
which a CDN can serve and revalidate. The rest, such as editing,
moderation, and accounts, depends on who is signed in.

## Decision

RFC 9110 (HTTP semantics), RFC 9111 (caching), RFC 5789 (PATCH), RFC
7396 (JSON Merge Patch), and RFC 9457 (problem details) are normative
for every route under `/v1`. Where they are silent, mostly on URL
design and response bodies, the White House Web API Standards are the
fallback, and an RFC always outranks them. The rules live in
`docs/conventions/http-api.md`, which lands with the API scaffold, and
a route that breaks one has a bug.

Where the RFCs leave a choice, dubbddb chooses:

- **Strong ETags from the representation.** Every successful GET gets
  a strong `ETag` hashed from its body, and `If-None-Match` is
  answered with 304. Writes evaluate `If-Match` and `If-None-Match`
  against the same hash of the current representation. No
  `Last-Modified` is sent.
- **Public reads are shared-cacheable.** GET and HEAD responses for
  the catalog and the graph don't depend on the session and never read
  it. They carry `Cache-Control: public` with a lifetime chosen per
  route, so a CDN can store them and revalidate them with their ETags.
  Responses that depend on the session are `private`, and account and
  auth responses are `no-store`.
- **PATCH is JSON Merge Patch only.** PATCH routes accept
  `application/merge-patch+json`, advertise it in `Accept-Patch`, and
  answer 415 to anything else. `null` clears a nullable field, and
  `null` on a required field, or a member the resource doesn't have,
  is a 422.
- **Errors are problem details.** Every error under `/v1`, including
  the framework's own 404 and 405, is `application/problem+json` with
  `type`, `title`, `status`, and `detail`, plus a stable `code` member
  that clients translate ([ADR 0006](0006-internationalization.md)).
- **URLs are nouns, collections are plural, and paths stay shallow**,
  following the White House standards.
- **Non-idempotent work is a POST named by a noun**, such as
  `/v1/auth/password-reset`, and DELETE carries no content.
- **HEAD, OPTIONS, and `Allow` come from middleware**, so every route
  supports them, and tests walk the route table so a new route can't
  opt out.
- **The 401 challenge waits for the auth ADR.** How a 401 names its
  authentication scheme depends on the session design, which arrives
  with accounts.

## Considered alternatives

- **Conventions decided route by route.** No document to maintain, but
  each route picks its own status codes and headers, and nothing gives
  review a rule to point at.
- **Private responses by default.** The safe default when every
  response depends on the session, but here it would keep every
  catalog read off the CDN.
- **A custom error envelope.** It could carry the same fields, but RFC
  9457 is the format that generic clients and libraries already know.
- **JSON Patch (RFC 6902) for PATCH.** It can express edits that merge
  patch can't, such as changes inside arrays. Catalog records are
  mostly fields that are either set or cleared, which merge patch
  expresses, and a merge patch document looks like the resource it
  changes. A resource that ever needs array edits can accept JSON
  Patch as a second format.
- **ETags from a version column.** Cheaper than hashing, but many
  representations include data from outside the row, such as aliases
  and graph neighborhoods, so a row version would miss changes. Weak
  ETags would rule out `If-Match`, which needs a strong comparison.

## Consequences

- Integrators and generic HTTP tooling get standard behavior, and
  reviewers have one document to check routes against.
- Once CDN caching ships with the public launch, a CDN can absorb most
  read traffic, and the API answers its revalidations with 304s.
- Catalog and graph routes must never read the session. A response
  that needs personalizing gets its own private route. Tests request
  every public route with and without a session and expect the same
  response.
- The API is locale-neutral
  ([ADR 0006](0006-internationalization.md)), so public responses
  don't vary by language either, and each URL has one cached copy.
- Hashing each response body costs a SHA-256 per GET, which is small
  next to the database round trip. A route that ever streams large
  bodies will need its own validator.
- The White House standards were archived in 2019 and won't change, so
  the conventions document records how they are read where they don't
  fit.

## Links

- [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110),
  [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111),
  [RFC 5789](https://www.rfc-editor.org/rfc/rfc5789),
  [RFC 7396](https://www.rfc-editor.org/rfc/rfc7396), and
  [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)
- [White House Web API Standards](https://github.com/WhiteHouse/api-standards)
- [ADR 0004](0004-shared-zod-contracts.md): the schemas these
  conventions shape
- [ADR 0006](0006-internationalization.md): stable error codes and a
  locale-neutral API
