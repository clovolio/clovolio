# Development

## Prerequisites

- Node.js 24 (see `.nvmrc`) and pnpm 9 (`corepack enable`)
- Docker, for the Postgres tests and the image build

## Setup

```sh
cp .env.dev .env
pnpm install
pnpm dev          # server on :3000, web on :5173 (proxies /api)
```

Open http://localhost:5173 and complete the setup. For demo data in an empty household:
`pnpm --filter @clovolio/server cli seed-demo`.

The server runs its TypeScript sources directly on Node 24 (type stripping), so there is no server
build step. Only erasable TypeScript is allowed (no enums, namespaces or parameter properties).
`pnpm dev` restarts the server when its sources (`apps/server/src`, `packages/core/src`,
`packages/db/src`) change; restart it yourself after editing `.env`.

## Layout

```
apps/server     Fastify API, CLI, serves the built web app
apps/web        Svelte 5 SPA: lib/router, lib/ui, lib/layout, lib/features, pages
packages/core   Pure domain logic: money, units, rates, goals, totals, formatting
packages/db     Kysely types, SQLite/Postgres connection, migrations
packages/config Shared tsconfig and ESLint presets
docker/         Dockerfile and compose files
docs/adr        Architecture decision records
```

Server modules follow `routes.ts` (TypeBox schemas) → `service.ts` (rules) → `repo.ts`
(Kysely only). All money math lives in `packages/core` on decimal.js; amounts and rates travel
as decimal strings. `pnpm check:money` guards against float parsing.

## Checks

```sh
pnpm lint         # ESLint + Prettier
pnpm typecheck    # tsc and svelte-check
pnpm test         # unit + integration on SQLite
pnpm build        # web bundle
pnpm test:e2e     # Playwright suite with axe checks (builds, starts a server on :3100)
```

Postgres tests:

```sh
docker compose -f docker/docker-compose.dev.yml up -d
TEST_DATABASE_URL=postgres://clovolio:clovolio@localhost:54329/clovolio pnpm test:pg
# The whole Playwright suite on Postgres (a fresh "e2e" schema each run):
E2E_DATABASE_URL=postgres://clovolio:clovolio@localhost:54329/clovolio pnpm test:e2e
```

Locally, Playwright can reuse an installed browser: `PW_CHANNEL=msedge pnpm test:e2e`
(or `chrome`); otherwise run `pnpm --filter @clovolio/web exec playwright install chromium`.

## Database migrations

```sh
pnpm db:migration:new add_something   # creates packages/db/src/migrations/NNNN_add_something.ts
pnpm db:migrate
```

Use portable schema only: TEXT for ids, decimals, JSON and timestamps; INTEGER for booleans.
Never edit a migration after it has been released: `packages/db/src/migrations/checksums.json`
holds a hash of each one and the tests fail when a file changes. When you tag a release, add its
last migration to `released.ts` and its hash to `checksums.json`; the upgrade-path tests then
migrate a database from that version's schema to the latest one on SQLite and Postgres.

## API types

Route schemas generate the OpenAPI spec, which generates the web client types:

```sh
pnpm gen:api
```

CI fails when the committed spec or types are stale.

## Translations

UI strings live in `apps/web/messages/en.json` and `id.json` (Paraglide). Add every key to both
files; a test checks that the keys and placeholders match. Indonesian uses the casual "kamu".

## Releasing

Versions follow Semantic Versioning; 1.x releases are drop-in upgrades.

1. Move the `## [Unreleased]` entries in `CHANGELOG.md` under `## [x.y.z] - YYYY-MM-DD`, add the
   compare links at the bottom, and set the version in every `package.json`.
2. If the release has new migrations, add `'x.y.z': '<last migration>'` to
   `packages/db/src/migrations/released.ts` and their hashes to `checksums.json` (see
   [Database migrations](#database-migrations)).
3. Run `pnpm lint && pnpm typecheck && pnpm test`, commit (`chore(release): x.y.z`), push, and
   wait for CI.
4. Tag the commit `vx.y.z` and push the tag. The release workflow builds the amd64 and arm64
   image, pushes `x.y.z`, `x.y` and `x` (and `latest`) to `ghcr.io/clovolio/clovolio`, and signs
   it with keyless cosign.
5. Create the GitHub release from the tag with that version's changelog section.
