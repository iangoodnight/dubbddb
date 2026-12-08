# 0003. graphile-worker projects catalog writes into Neo4j

- Status: accepted
- Date: 2026-12-03

## Context

[ADR 0001](0001-postgres-with-a-graph-read-model.md) keeps the catalog
in Postgres and serves graph queries from a Neo4j read model. Every
change to the catalog has to reach Neo4j, and the two databases share
no transaction: a write can succeed in one and fail in the other. The
graph may lag by seconds, but it must not drift. After any sequence of
edits, retries, and failures, it has to match Postgres.

## Decision

A catalog write and a sync job for each entity it touches commit in
one Postgres transaction. graphile-worker keeps its queue in Postgres,
and its `graphile_worker.add_job()` SQL function adds a job inside the
caller's transaction, so the queue serves as the outbox: a rolled-back
write leaves no job, and a committed write always has one.

A job carries only the entity's type and UUID. The worker reads that
entity's current state from Postgres and writes it to Neo4j by UUID,
or deletes it there if it no longer exists. Because every run
converges on the current state, retries, duplicate jobs, and jobs that
run out of order all end in the same graph.

`graph:rebuild` runs the same function over every entity, with batched
`UNWIND` writes, and recreates the read model from scratch. A property
test verifies that any random sequence of edits produces the same
graph whether it is applied one job at a time or rebuilt.

## Considered alternatives

- **Writing both databases in the request.** There's no queue to run,
  but a failure between the two writes leaves the databases
  disagreeing, with nothing to retry.
- **A dedicated outbox table.** The first design: each write adds an
  outbox row, and a job relays it to Neo4j. graphile-worker's queue
  already lives in Postgres and is written in the same transaction, so
  a second table would duplicate it.
- **pg-boss.** It also keeps its queue in Postgres, creates jobs
  inside an existing transaction through a Kysely adapter, and
  supports LISTEN/NOTIFY. Either would work. graphile-worker's
  `add_job()` is plain SQL, so a trigger or a migration can queue a
  job without going through application code.

## Consequences

- The graph can't stay out of step with Postgres: a failed job
  retries, and `graph:rebuild` repairs anything else.
- Jobs are idempotent by construction, so delivery doesn't need to be
  exactly once.
- The worker runs as its own process next to the API, with its own
  deploys, logs, and alerts.
- graphile-worker listens for new jobs with LISTEN/NOTIFY, so it needs
  a direct database connection. A transaction-mode connection pooler
  won't work for it.
- Edits reach the explorer a few seconds after they commit, a delay
  ADR 0001 already accepts.

## Links

- [ADR 0001](0001-postgres-with-a-graph-read-model.md): the read model
  this projection maintains
- [ADR 0002](0002-catalog-model.md): the entities a job can carry
- [graphile-worker: adding jobs through SQL](https://worker.graphile.org/docs/sql-add-job)
- [pg-boss](https://timgit.github.io/pg-boss/)
