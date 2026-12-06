# ADR-0006: In-process scheduler, single instance

Status: accepted (0.2)

## Context

Clovolio needs a few background jobs: crypto prices while someone uses the app, fiat rates once a
day, session cleanup, and (from 0.5) reminders. A queue or Redis would double the moving parts of a
one-container install.

## Decision

Run jobs in the server process with croner, behind the `Scheduler` interface that `buildApp`
accepts. Jobs are idempotent, never overlap (`protect`), and record their last run in `kv`.
Crypto prices refresh at most every 10 minutes and only while the app was used in the last
30 minutes; fiat rates refresh daily, and at once when a currency in use has no rate yet.

## Consequences

- Running more than one replica is not supported: jobs would run twice. This is documented.
- A downstream build can pass a DB-locked or queue-backed `Scheduler` instead.
