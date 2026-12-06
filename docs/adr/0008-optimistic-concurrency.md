# ADR-0008: Optimistic concurrency and restore merge rules

Status: accepted (0.2; restore part applies from 0.4)

## Context

Two members can edit the same check-in draft or goal. Restoring a backup into a server that already
has data needs a rule for which record wins.

## Decision

- Every mutable table has an integer `version`. Updates send the version they read; the server
  updates `where version = ?` and returns **409 Conflict** when nothing matched. The UI then reloads.
- Restore (0.4) matches records by id first, then by natural key (check-in by month, holding by
  platform + name, goal by name, life event by month + name), and the newer `updated_at` wins.
  Every table has `created_at` and `updated_at` for this.

## Consequences

- No locks are held between read and write; stale writes fail loudly instead of overwriting.
