# Architecture decision records

Short records of decisions that shape the code: context → decision → consequences.

| ADR                                         | Decision                                                        |
| ------------------------------------------- | --------------------------------------------------------------- |
| [0001](0001-kysely.md)                      | Kysely for SQLite and Postgres                                  |
| [0002](0002-svelte-spa-code-router.md)      | Svelte + Vite SPA with a code-defined router, served by Fastify |
| [0003](0003-decimal-strings.md)             | Decimal strings for money and rates                             |
| [0004](0004-monthly-snapshots-usd-pivot.md) | Monthly snapshots with frozen USD-pivot rates                   |
| [0005](0005-extension-api.md)               | Extension API for downstream distributions                      |
| [0006](0006-in-process-scheduler.md)        | In-process scheduler, single instance                           |
| [0007](0007-agpl-cla.md)                    | AGPL-3.0 (CLA dropped for now)                                  |
| [0008](0008-optimistic-concurrency.md)      | Optimistic concurrency and restore merge rules                  |
| [0009](0009-staged-ci.md)                   | CI checks and Postgres support                                  |
| [0010](0010-node-type-stripping.md)         | Run the server's TypeScript directly on Node 24                 |
