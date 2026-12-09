# @dubbddb/api

## 0.1.0

### Minor Changes

- The first release, the walking skeleton. `GET /v1/people/{id}` reads
  a person, with their other names: in their native script, romanized,
  and stage names. `GET /v1/people/{id}/neighborhood` reads the graph
  around them: the characters they voiced, every credit for those
  characters, and the people, productions, and works those credits
  connect. `GET /health` reports the running version and commit, and
  whether both databases answer. Every error comes back as problem
  details (RFC 9457), and `openapi.json` describes every route in
  OpenAPI 3.1.
