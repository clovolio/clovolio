# ADR-0005: Extension API for downstream distributions

Status: accepted (0.1)

## Context

A private hosted edition will add sign up, billing and sync. A long-lived fork turns every upstream
change into a merge conflict.

## Decision

Upstream exposes generic extension points and never imports downstream code:

- Server: `buildApp({ plugins, features, migrationFolders, platformSources, priceProviders,
notifiers, authProviders, scheduler })`; plugins mount under `/api/v1` and use `app.clovolio`
  (db, config, features, audit) and the exported guards.
- Web: `mountApp({ routes, slots, features })` with the exported `coreRoutes`, UI components and
  named slots (`nav.extra`, `login.footer`, `settings.sections`, `platform.actions`,
  `goals.after`).
- Data: every domain table has `household_id`; repo functions take it first.

Packages stay workspace-internal (0.x, not published) until hosted work starts.
A sample downstream build that uses only these exports was kept in the repository until 1.0;
it now lives outside the public repository, so CI no longer builds it.

## Consequences

- These exports are treated as public API: changes need a note in the changelog.
- With the sample build out of CI, a change that breaks an extension point is caught only by the
  server and web tests, not by a downstream build.
