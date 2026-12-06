# Migrations

`pnpm db:migrate` applies the migrations in this folder in file-name order, and
each one runs once. Name a migration `NNNN-what-it-does.ts`, numbered after the
last one. It exports an `up` function that takes a `Kysely<unknown>` and writes
its changes in SQL, with Kysely's `sql` template tag.

Name tables and columns in snake_case. The generated types and the query builder
use camelCase, and Kysely converts between the two
([ADR 0008](../../../docs/decisions/0008-name-casing.md)).

Migrations only move forward. There are no `down` functions, and a merged
migration never changes: a later migration corrects it. CI holds every pull
request to that. Its `migrations` job fails when the pull request modifies,
deletes, or renames a migration that is already on `main`.

After adding one, run `pnpm db:codegen`. It migrates a throwaway Postgres and
regenerates `src/schema.ts`, the Kysely types, from the result. A test fails
until the committed types match the migrations.

Staging and production apply each new migration to a database that already holds
rows, and `test/upgrade.test.ts` does the same. It migrates a fresh database to
the migration before the newest, copies in the development fixtures, in the
tables and columns that migration has, and then runs `migrate`. The test fails
when the newest migration fails on those rows, changes a value, adds or removes
a row, or stops a write to an existing row from queueing its graph sync. A
migration that changes existing rows on purpose updates the test to expect the
change.
