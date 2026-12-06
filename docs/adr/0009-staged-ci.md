# ADR-0009: CI checks and Postgres support

Status: accepted

## Context

Clovolio supports SQLite and Postgres and ships as a Docker image. The checks have to catch
regressions on both databases without making every change slow.

## Decision

- Every pull request and push to `main`: lint, typecheck, money check, generated API types
  current, unit and integration tests on SQLite, web build, the full Playwright suite on desktop
  and phone with axe WCAG checks, and a single-arch Docker build with a health check.
- Every pull request and push to `main`, on Postgres 17: the integration tests and the full
  Playwright suite.
- CodeQL on every change; Chromium and WebKit end-to-end runs nightly.
- Release on a version tag: the same checks, multi-arch images, an SBOM and keyless signing.
- GitHub Actions pinned to commit SHAs; Renovate waits 3 days per dependency release.
- Upgrade-path tests migrate a database from every released schema to the latest one on both
  databases; released migrations are pinned by checksum.

## Consequences

- Pull requests take longer because they run on two databases.
- WebKit-only regressions can wait up to a day for the nightly run.
