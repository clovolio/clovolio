# ADR-0002: Svelte + Vite SPA with a code-defined router

Status: accepted (0.1)

## Context

A private downstream build must add and reuse pages from packages. SvelteKit builds routes from
the filesystem, so pages cannot simply be imported from a package. The app is behind a login and
gains nothing from server rendering. A strict CSP (`script-src 'self'`, `style-src 'self'`) rules
out inline bootstrap scripts.

## Decision

Build a Svelte 5 single-page app with Vite and a small in-house History API router
(`apps/web/src/lib/router`, about 150 lines) driven by a route table
`{ path, page | load, guard, nav, activeNav, bare }`. `mountApp({ routes, slots, features })` is the
single entry point. Fastify serves the built files from the same origin.

Maintained Svelte 5 routers were considered; keeping the route-table format ours mattered more
than saving ~150 lines, and the router has no dependencies.

Styles only through tokens and scoped CSS; dynamic styles only through `style:` directives
(CSSOM), never `style=""` markup, so the CSP needs no `unsafe-inline`.

## Consequences

- One container, no CORS; the Vite dev server proxies `/api`.
- Downstream routes and UI slots are plain data passed to `mountApp`.
- A Playwright test fails on any CSP violation.
