# Architecture decision records

Short records of decisions that shape the code: context → decision → consequences.

| ADR                                         | Decision                                                        |
| ------------------------------------------- | --------------------------------------------------------------- |
| [0001](0001-kysely.md)                      | Kysely for SQLite and Postgres                                  |
| [0002](0002-svelte-spa-code-router.md)      | Svelte + Vite SPA with a code-defined router, served by Fastify |
| [0003](0003-decimal-strings.md)             | Decimal strings for money and rates                             |
| [0004](0004-monthly-snapshots-usd-pivot.md) | Monthly snapshots with frozen USD-pivot rates                   |
| [0005](0005-extension-api.md)               | Extension API for downstream distributions                      |
| [0007](0007-agpl-cla.md)                    | AGPL-3.0 with a CLA                                             |
| [0009](0009-staged-ci.md)                   | Staged CI and the Postgres support timeline                     |
| [0010](0010-node-type-stripping.md)         | Run the server's TypeScript directly on Node 24                 |

0006 (in-process scheduler) and 0008 (optimistic concurrency and restore merge rules) are written
with the features that need them in 0.2.
