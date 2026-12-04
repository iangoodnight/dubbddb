# 0004. Shared Zod schemas define the API contract

- Status: accepted
- Date: 2026-12-03

## Context

dubbddb is TypeScript end to end. The Fastify API, the React web app, and the
editor's forms all need to agree on the shape of every request, response, and
error. The editor also validates the same input twice: in the form, for quick
feedback, and in the API, where it counts.

delve-moar faced the same problem and made its generated `openapi.json` the
source of truth. That fits a Python API with a TypeScript web app and a Go CLI,
where only a language-neutral document can sit between them. dubbddb has no
second language, but outside consumers, such as people using the data or a
possible MCP server, still need a documented HTTP API.

## Decision

A `contracts` workspace package holds a Zod schema for every request, response,
and error, including a shared error envelope with stable error codes.

- The API registers those schemas on its routes through
  `fastify-type-provider-zod`, which validates requests, serializes responses,
  and types the route handlers.
- The web app imports the same schemas for its API client and for form
  validation with react-hook-form.
- OpenAPI 3.1 is generated from the schemas through `@fastify/swagger` and
  committed as `openapi.json`. CI fails when the committed file is out of date.

OpenAPI is the published description of the API, for outside consumers and
rendered docs. It is an output, not the source.

## Considered alternatives

- **OpenAPI as the source, as in delve-moar.** It would put a code generator
  between TypeScript and TypeScript, and generated types don't validate anything
  at runtime, so the forms would still need schemas of their own.
- **tRPC.** End-to-end types with no schema document at all. But its procedure
  calls aren't a resource-oriented HTTP API: the conventions in
  [ADR 0005](0005-http-api-conventions.md), such as resource URLs, ETags, and
  public GETs cached by CDNs, don't map onto it, and outside consumers would get
  no documented API.
- **TypeBox.** Fastify's most native type provider, because its schemas are JSON
  Schema already. Zod was chosen because the web app's forms and the API's
  configuration checks use it too, so one library covers every boundary.

## Consequences

- One schema checks a form in the browser, the request at the API, and the
  response on the way out. Changing it is a TypeScript change that the compiler
  follows to every caller.
- TypeScript consumers need no code generation. `openapi.json` is generated, but
  committed so contract changes show up in review.
- The schemas have to stay representable in OpenAPI. Transforms, custom types,
  and `Date` objects have no JSON Schema form, so the contracts keep to
  declarative types, with dates as ISO 8601 strings.
- dubbddb deliberately differs from delve-moar here, and this ADR records why.
- Every package depends on Zod and on the type provider keeping pace with it, so
  a Zod major upgrade touches the whole workspace.

## Links

- [delve-moar ADR 0001: OpenAPI is the single source of truth for the API contract](https://github.com/iangoodnight/delve-moar/blob/dev/docs/decisions/0001-openapi-as-source-of-truth.md)
- [ADR 0005](0005-http-api-conventions.md): the HTTP conventions the contract
  follows
- [Fastify type providers](https://fastify.dev/docs/latest/Reference/Type-Providers/)
- [fastify-type-provider-zod](https://github.com/turkerdev/fastify-type-provider-zod)
- [Zod: JSON Schema](https://zod.dev/json-schema)
