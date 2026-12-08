# 0008. Postgres names are snake_case, and TypeScript names are camelCase

- Status: accepted
- Date: 2026-12-05

## Context

Postgres folds unquoted names to lower case, so its tables and columns
are named in snake_case, such as `name_language` and `credit_source`.
TypeScript names properties in camelCase, and so do most JSON APIs
that TypeScript reads. Neo4j's naming recommendations also call for
camelCase property keys.

The catalog's generated types used the database's names unchanged, so
snake_case ran through the TypeScript code and into the graph's node
properties, and the API would have carried it into its JSON bodies.
Each layer needs one style, and the conversion between them has to
happen somewhere.

## Decision

Postgres keeps snake_case: migrations, constraints, and hand-written
SQL use its names. Everything in TypeScript uses camelCase, and so
does everything that TypeScript writes, including JSON bodies and
Neo4j property keys.

The conversion happens at the database boundary. `createDatabase` adds
Kysely's `CamelCasePlugin`, which converts the names in the queries
the query builder makes and the keys of every result row, and
`pnpm db:codegen` generates the types in camelCase to match.

- Hand-written `sql` uses Postgres's names, but the plugin still
  camelCases the rows it returns, so a raw query gives its columns
  one-word aliases where it can.
- Migrations run without the plugin, since they are SQL.
- Values are not names. Enum values such as `live_action` and the
  API's error codes such as `not_found` stay as they are.

## Considered alternatives

- **Converting at the wire.** Keep snake_case in TypeScript and
  camelCase the JSON on the way out, the way pydantic's alias
  generators do in Python. In Python, snake_case is the language's own
  style. In TypeScript it isn't, so the application code would read
  unlike other TypeScript, and the API that writes the JSON would use
  a different style from the web app that reads it.
- **Renaming in each query.** Keep snake_case types, and alias the
  columns each API route reads, as in `name_language as nameLanguage`.
  It's explicit and needs no plugin, and the response schemas would
  catch a missed alias. But every query repeats the mapping, the
  TypeScript code mixes both styles, and the graph keeps snake_case
  properties.
- **snake_case JSON.** Some well-known APIs use it, and the API would
  need no conversion. The web app is TypeScript, though, so its code
  would read snake_case properties throughout.

## Consequences

- SQL reads like SQL, and TypeScript, JSON, and Cypher each follow
  their own conventions.
- Rows from hand-written queries come back camelCased, which can
  surprise. One-word aliases keep the SQL and the TypeScript in
  agreement.
- The plugin also renames keys inside nested objects, such as the
  contents of a `jsonb` column. A column that stores JSON with its own
  key style will need the plugin's `maintainNestedObjectKeys` option
  or its own handling.
- Renaming the graph's properties takes only `pnpm graph:rebuild`,
  since the graph is a read model.

## Links

- [Kysely: CamelCasePlugin](https://kysely-org.github.io/kysely-apidoc/classes/CamelCasePlugin.html)
- [Cypher: naming rules and recommendations](https://neo4j.com/docs/cypher-manual/current/syntax/naming/)
- [ADR 0002](0002-catalog-model.md): the tables and columns being
  named
- [ADR 0004](0004-shared-zod-contracts.md): the schemas that define
  the JSON
