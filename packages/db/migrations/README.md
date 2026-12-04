# Migrations

`pnpm db:migrate` applies the migrations in this folder in file-name order, and
each one runs once. Name a migration `NNNN-what-it-does.ts`, numbered after the
last one. It exports an `up` function that takes a `Kysely<unknown>` and writes
its changes in SQL, with Kysely's `sql` template tag.

Migrations only move forward. There are no `down` functions, and a merged
migration never changes: a later migration corrects it.
