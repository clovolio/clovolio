# Clovolio

Clovolio is a goal-first net worth tracker. Users set floors ("never below Rp 40 jt") and
targets ("0.05 BTC by 2028"), do a short monthly check-in, and Clovolio says whether every
goal is still safe. This repo is phase 1: the open source, self-hosted edition (AGPL-3.0).

## Start of every session

Read `tmp/plan/tasks.md` at the start of every session and update it before ending.
Log the session in `tmp/plan/progress-log.md`; small decisions go in `tmp/plan/decisions.md`,
questions for the owner in `tmp/plan/questions.md`.

## Reference docs (private, gitignored)

The product, design and architecture docs live in `tmp/reference/`. They are private plans:
never commit them, never copy them into `docs/` or other committed files.
Order of authority when they disagree:

1. `01-spec-phase-1-self-hosted.md` for product behavior
2. `06-tech-spec-phase-1.md` for technical choices
3. `05-design-guideline-and-handover.md` for visuals
4. `prototype/clovolio-prototype.dc.html` for exact layout and copy

## Fixed decisions (ask before changing)

- Scope: full phase 1 of doc 01; open source repo only. No sign up, billing, WhatsApp,
  Connect sync or plan cards. Extension points from doc 06 §16 are built in.
- Stack: Node 24 LTS, pnpm workspaces, Fastify 5 + TypeBox, Svelte 5 + Vite SPA with a
  code-defined router (not SvelteKit), Kysely on SQLite (`better-sqlite3`) and Postgres (`pg`),
  decimal.js, Paraglide i18n (`en` default, `id`), Vitest + Playwright, Docker.
- Layout: `apps/server`, `apps/web`, `packages/core`, `packages/db`, `packages/config`,
  `docker/`, `docs/` (public docs only: ADRs and user guides). No `examples/` in the public
  repo: the downstream sample lives in `tmp/examples/downstream-hello` (gitignored).
- Data: rates use a USD pivot (`usd_per_unit`); every domain table has `household_id`,
  `created_at`, `updated_at`, `version`; amounts and rates are decimal strings.
- Design: "Emas Terang" tokens as CSS variables in `apps/web/src/styles/tokens.css`;
  Plus Jakarta Sans self-hosted; no third-party font or CDN calls; `--text-4` is `#646B7D`.
- License AGPL-3.0 with a CLA. Packages are workspace-internal; publish nothing.
- The name "Clovolio" is not cleared: no public GitHub repo, npm package or Docker Hub image.

## Commands

```sh
pnpm install          # install workspace
pnpm dev              # server (:3000) + web (:5173, proxies /api)
pnpm lint             # eslint + prettier check
pnpm typecheck        # tsc / svelte-check in every package
pnpm test             # unit + integration (SQLite)
pnpm test:pg          # integration on Postgres (needs docker/docker-compose.dev.yml up)
pnpm test:e2e         # Playwright (builds and starts the server)
pnpm build            # build the web app (server runs TS sources on Node 24)
pnpm check:money      # fail on float parsing near money
pnpm gen:api          # regenerate openapi.json and web client types
pnpm db:migrate       # run migrations against DATABASE_URL
pnpm db:migration:new <name>
PW_CHANNEL=msedge pnpm test:e2e   # reuse an installed browser locally
```

## Conventions

- Conventional Commits with the task ID: `feat(core): evaluate floor goals [M01-CORE-003]`.
  No AI attribution trailers.
- Tests are required. `packages/core` is test-first. Server routes get `app.inject()` tests.
- No money math outside `packages/core`: no `parseFloat`/`Number()` on amounts, no SQL sums.
- Server modules: `routes.ts` (TypeBox) → `service.ts` (rules) → `repo.ts` (Kysely only).
  Every repo function takes `householdId` first.
- Colors only through tokens; no hex values in components.
- Every UI string exists in both `apps/web/messages/en.json` and `id.json`.
