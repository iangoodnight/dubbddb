# @dubbddb/api

## 0.1.1

### Patch Changes

- 7453f84: The API reports its unexpected errors to its maintainers
  through Sentry, with nothing that identifies the reader who met
  them.
- 0480e7e: The API sends Sentry its errors only, and counts no
  sessions there.
- 81c3b3c: While the `NOINDEX` setting is on, every API response and
  every page asks search engines not to index it, so a site that isn't
  open yet stays out of search results.
- 50d30d3: The OpenAPI document lists production, at
  `https://api.dubbddb.com`, and staging at its new address,
  `https://api.staging.dubbddb.com`.
- 71b24aa: The rate limit counts each reader by their own address
  behind the hosting provider's proxy, so one reader no longer uses up
  everyone's requests.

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
