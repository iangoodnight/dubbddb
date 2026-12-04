# 0005. HTTP API conventions: delve-moar's, with public reads cacheable by CDNs

- Status: accepted
- Date: 2026-12-03

## Context

The API is a public contract, used by the web app now and by outside clients
later ([ADR 0004](0004-shared-zod-contracts.md)). delve-moar's ADR 0017 already
settled how its API uses HTTP. RFC 9110, RFC 9111, RFC 5789, and RFC 7396 are
normative, the White House Web API Standards fill in where the RFCs are silent,
and a conventions document spells out the rules that reviewers hold every route
to. Starting dubbddb with the same rules skips the audit that produced them.

Two things differ here. delve-moar's routes read a session, so its responses are
private by default and stay out of shared caches. Most of dubbddb's traffic will
be anonymous reads of a public catalog, which a CDN can serve and revalidate.
And dubbddb has no released routes, so a rule that delve-moar keeps only for
compatibility doesn't bind it.

## Decision

dubbddb adopts delve-moar's ADR 0017 for every route under `/v1`, with three
changes:

- **Public reads are shared-cacheable.** GET and HEAD responses for the catalog
  and the graph don't depend on the session and never read it. They carry
  `Cache-Control: public` with a lifetime chosen per route, so a CDN can store
  them and revalidate them with their ETags. Responses that depend on the
  session, such as the account, the editor, and the moderation queue, are
  `private`, and account and auth responses are `no-store`.
- **Errors are RFC 9457 problem details.** Every error is
  `application/problem+json`, with `type`, `title`, `status`, and `detail`, plus
  a stable `code` member that clients translate
  ([ADR 0006](0006-internationalization.md)). delve-moar keeps its own envelope
  only because changing it would break released routes, and dubbddb has none.
  RFC 9457 now covers error bodies, so under ADR 0017's own precedence it
  outranks the White House format.
- **The 401 challenge waits for the auth ADR.** How a 401 names its
  authentication scheme depends on the session design, which arrives with
  accounts.

Everything else carries over: strong ETags computed from the representation
bytes, `If-None-Match` answered with 304, and writes checked with `If-Match`;
PATCH as JSON Merge Patch only; plural nouns in shallow URLs; non-idempotent
work as a POST named by a noun; and HEAD, OPTIONS, and `Allow` from middleware.
dubbddb's own `docs/conventions/http-api.md` lands with the API scaffold,
starting from delve-moar's.

## Considered alternatives

- **delve-moar's conventions unchanged.** Private-by-default caching would keep
  every catalog read off the CDN, and its error envelope would trade the
  standard format for compatibility dubbddb doesn't need.
- **delve-moar's error envelope, for consistency.** Both projects would share
  one error shape, but RFC 9457 is the format generic clients and libraries
  already know.
- **New conventions from scratch.** The RFCs and delve-moar's audit already
  answer most questions, and two projects that agree on HTTP are easier to work
  on side by side.

## Consequences

- Once CDN caching ships with the public launch, a CDN can absorb most read
  traffic, and the API answers its revalidations with 304s.
- Catalog and graph routes must never read the session. A response that needs
  personalizing gets its own private route. Tests request every public route
  with and without a session and expect the same response.
- The API is locale-neutral ([ADR 0006](0006-internationalization.md)), so
  public responses don't vary by language either, and each URL has one cached
  copy.
- Hashing each response body costs a SHA-256 per GET, which is small next to the
  database round trip.
- dubbddb and delve-moar now differ on caching and on the error format, and this
  ADR records why.

## Links

- [delve-moar ADR 0017: HTTP semantics](https://github.com/iangoodnight/delve-moar/blob/dev/docs/decisions/0017-http-semantics.md)
- [delve-moar's HTTP API conventions](https://github.com/iangoodnight/delve-moar/blob/dev/docs/conventions/http-api.md)
- [RFC 9110](https://www.rfc-editor.org/rfc/rfc9110),
  [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111),
  [RFC 5789](https://www.rfc-editor.org/rfc/rfc5789),
  [RFC 7396](https://www.rfc-editor.org/rfc/rfc7396), and
  [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457)
- [White House Web API Standards](https://github.com/WhiteHouse/api-standards)
- [ADR 0004](0004-shared-zod-contracts.md): the schemas these conventions shape
