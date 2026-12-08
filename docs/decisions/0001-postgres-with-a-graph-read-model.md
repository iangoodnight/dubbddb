# 0001. Postgres is the system of record, and Neo4j is a read model

- Status: accepted
- Date: 2026-12-03

## Context

dubbddb is a fan-curated database of anime dub voice actors, explored
as a graph. Its data does two jobs that pull storage in different
directions.

Curation is wiki work. Nothing is imported: every credit arrives
through the editor as a proposed edit with citations, waits for review
unless a trusted editor made it, and keeps a full history with diffs
and reverts. That side needs foreign keys, unique and check
constraints, required fields, transactions, backups, and the auth and
job libraries built around them.

Exploration is graph work: a person's neighborhood, the shortest path
between two actors through the productions they share, and later
community detection and centrality across the whole network.

## Decision

Postgres 18 is the system of record. Everything users edit lives
there: people, characters, works, productions, credits, and sources
now, and users, edits, and revisions once the editor exists.
Constraints in the database enforce integrity.

Neo4j Community Edition holds a read model of the credit graph,
derived from Postgres. Graph queries run against it: neighborhoods,
`SHORTEST` paths, and later the Graph Data Science algorithms. Entity
pages, search, and everything else read Postgres.

Neo4j holds nothing that Postgres doesn't. A `graph:rebuild` command
recreates the whole read model from Postgres, and
[ADR 0003](0003-graph-projection.md) covers how each write reaches it.

## Considered alternatives

- **Neo4j alone.** One database, with the strongest graph features of
  the options here. But Community Edition can't require a property or
  enforce a key constraint (those are Enterprise features), so the
  integrity a moderated wiki needs would move into application code.
  Online backups are Enterprise-only too, and Better Auth has no
  official Neo4j adapter. It is the better choice for a single
  database, but it lacks what curation needs most.
- **Postgres with Apache AGE.** One database, with Cypher over
  relational tables. But AGE's `shortestPath()` expands
  variable-length paths without stopping at the first match, which
  makes it slow on heavily connected actors. Its Node clients are
  alpha or unmaintained, its small team ships slowly (no release
  supports Postgres 19 yet), and the only managed host found that
  offers it was Azure.
- **SQL/PGQ in Postgres.** Standard graph queries reached the Postgres
  19 betas but were pulled before release. They can return in Postgres
  20 at the earliest, and the beta handled only fixed-length patterns.
- **Kùzu, Memgraph, or SurrealDB.** Kùzu's npm package is no longer
  supported. Memgraph and SurrealDB use the Business Source License
  and have smaller ecosystems than Neo4j.

## Consequences

- Postgres enforces the integrity that Neo4j Community Edition can't,
  and it can run as a managed service with point-in-time recovery.
- Neo4j needs no backups. The rebuild recreates it, and running that
  rebuild is its recovery drill.
- There are two databases and a worker process to run, test, and
  deploy. Testcontainers has modules for both, so tests run against
  the real databases. Neo4j runs on the JVM, needs about 2 GB of
  memory, and is the one service dubbddb hosts itself.
- An approved edit reaches the graph seconds after it commits. Edits
  already wait for review and entity pages read Postgres, so the delay
  is acceptable.
- A graph query can use only what the projection carries. A query that
  needs more means changing the projection and rebuilding.

## Links

- [ADR 0002](0002-catalog-model.md): the catalog model the read model
  is built from
- [ADR 0003](0003-graph-projection.md): how writes reach Neo4j
- [apache/age#2350](https://github.com/apache/age/issues/2350):
  `shortestPath()` runs on variable-length expansion
- [Neo4j Cypher manual: constraints](https://neo4j.com/docs/cypher-manual/25/schema/constraints/)
- [Neo4j Operations Manual: editions](https://neo4j.com/docs/operations-manual/current/introduction/)
- [Neon: SQL/PGQ reverted from PostgreSQL 19](https://neon.com/postgresql/postgresql-19/sql-pgq-graph-queries)
