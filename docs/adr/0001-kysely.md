# ADR-0001: Kysely for SQLite and Postgres

Status: accepted (0.1)

## Context

Clovolio runs on SQLite by default (one file, tiny servers) and must also support Postgres with the
same code and migrations. Prisma needs one provider per schema (two schemas, two migration
histories, a query engine binary per platform). Drizzle defines tables per dialect.

## Decision

Use Kysely. Queries and the migration schema builder are dialect-neutral; types come from one
`Database` interface written by hand in `packages/db`. Drivers: `better-sqlite3` (WAL,
`foreign_keys=ON`, `busy_timeout=5000`, `synchronous=NORMAL`) and `pg`.

Portable rules: TEXT for ids, decimals, JSON and ISO timestamps; INTEGER for booleans; no
dialect-only SQL; no `SUM`/`ORDER BY` on amounts.

## Consequences

- Table types are maintained by hand next to the migrations.
- The same tests run on both databases (`TEST_DATABASE_URL`).
- Downstream builds add namespaced migration folders with their own tracking tables.
