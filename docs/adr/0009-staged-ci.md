# ADR-0009: Staged CI and Postgres support timeline

Status: accepted (0.1)

## Context

Full release tooling and a doubled test matrix slow a part-time project down early.

## Decision

- 0.1: lint, typecheck, money check, unit and integration tests on SQLite, web build, one
  Playwright smoke test, and a single-arch Docker build with a health check. Postgres integration
  runs weekly and on demand. Actions are pinned to commit SHAs; Renovate waits 3 days per release.
- 0.5: full Playwright suite and axe on pull requests.
- 0.9: Postgres on every pull request, release pipeline (multi-arch images, signing, SBOM), CodeQL.
- 1.0: migration tests from every released schema on both databases.

## Consequences

- A Postgres regression can go unnoticed for up to a week before 0.9.
