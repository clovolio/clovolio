<div align="center">

<img src="apps/web/public/icons/icon.svg" alt="Clovolio logo" width="96" height="96" />

# Clovolio

**Goal-first net worth tracker you host yourself**

[Website](https://clovolio.github.io) | [Docs](https://clovolio.github.io/docs/) | [Install](https://clovolio.github.io/docs/installation/) | [FAQ](https://clovolio.github.io/docs/faq/) | [Releases](https://github.com/clovolio/clovolio/releases)

[![CI](https://github.com/clovolio/clovolio/actions/workflows/ci.yml/badge.svg)](https://github.com/clovolio/clovolio/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/clovolio/clovolio)](https://github.com/clovolio/clovolio/releases/latest) [![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

</div>

**Clovolio** is an open source net worth tracker built around goals. Most trackers start from a
dashboard of returns. Clovolio starts from the promises you make to yourself: "never let my
emergency cash drop below Rp 40M", "hold 0.05 BTC by 2028". Once a month you do a short check-in,
and Clovolio tells you whether every goal is still safe. It runs on your own server, in English
and Bahasa Indonesia.

<div align="center">
  <img src="docs/images/goals.png" alt="Goals page: liquid net worth, floors and targets" width="860" />
</div>

## Why Clovolio?

Clovolio is for you if you are...

- 🎯 setting floors your money must never go below, and targets to reach
- 🗓️ happier with a short monthly check-in than with a daily ledger of transactions
- 🧱 keeping an emergency fund, a house fund or a school fund safe while you invest the rest
- 🌏 holding rupiah, dollars, gold, stablecoins and bitcoin side by side
- 👨‍👩‍👧 sharing the picture with your household, without sharing every amount
- 🔒 valuing privacy and owning your data
- 📈 tired of updating a wealth spreadsheet every month

## Features

- ✅ Floor and target goals by asset class, in BTC units, in stablecoins (USDT) or in gold by weight
- ✅ A coach line that says whether every floor is safe; dated targets show the monthly amount needed
- ✅ Monthly check-in prefilled from last month, with live conversion and each month's rates frozen
- ✅ Review and realign: every broken floor gets a plan and a note you will see again
- ✅ Correct a saved month later, with an "Edited" mark
- ✅ Check before buying, with an optional 48-hour cooling-off
- ✅ Platforms and holdings in any supported currency, stablecoin, coin or gold; allocation by class
- ✅ Live prices (CoinGecko, ExchangeRate-API, ECB rates for past months) with manual overrides
- ✅ Timeline with headline figures, the all-time peak, life events, and illiquid assets on top for
  total net worth
- ✅ Illiquid assets (house, car, business share) whose value follows a yearly rate, with a yearly check
- ✅ Spreadsheet import (.xlsx, .csv or pasted rows; long or wide layouts)
- ✅ Household: viewers see goals, the timeline and totals, with amounts and notes only if you allow
- ✅ Reminders by email and web push
- ✅ Encrypted backups, restore with a preview, .xlsx export
- ✅ Two-step login (TOTP) with recovery codes
- ✅ Optional AI monthly summary (OpenAI-compatible or Anthropic) with an exact preview of what is
  sent
- ✅ SQLite or Postgres
- ✅ Installable app (PWA) for desktop and phone; English and Bahasa Indonesia

## Technology stack

Clovolio is written in [TypeScript](https://www.typescriptlang.org) and organized as a
[pnpm](https://pnpm.io) workspace.

### Backend

The server runs on [Node.js](https://nodejs.org) 24 with [Fastify](https://fastify.dev) and
TypeBox schemas, and stores data with [Kysely](https://kysely.dev) in
[SQLite](https://www.sqlite.org) or [PostgreSQL](https://www.postgresql.org). Every money
calculation goes through [decimal.js](https://mikemcl.github.io/decimal.js/) in a shared core
package.

### Frontend

The web app is a [Svelte](https://svelte.dev) 5 single-page app built with
[Vite](https://vite.dev), translated with [Paraglide](https://inlang.com/m/gerre34r/library-inlang-paraglideJs),
and tested with [Vitest](https://vitest.dev) and [Playwright](https://playwright.dev).

See [docs/architecture.md](docs/architecture.md) and the decision records in [docs/adr](docs/adr).

## Self-hosting

Requirements: Docker with Compose v2.24+, on amd64 or arm64 (32-bit arm/v7 is not supported). The
compose file runs the published image `ghcr.io/clovolio/clovolio:1`, signed with cosign.

```sh
git clone https://github.com/clovolio/clovolio.git && cd clovolio
cp .env.example .env
# set SESSION_SECRET in .env, e.g. openssl rand -hex 32
docker compose -f docker/docker-compose.yml up -d
```

`:1` follows the latest 1.x release; pin `:1.0.0` in the compose file to stay on an exact
version. The [self-hosting guide](docs/self-hosting.md#verify-the-image-optional) shows how to
verify the image signature.

Open http://localhost:3000 and complete the setup. Put Clovolio behind a reverse proxy with HTTPS
(for example Caddy) before using it over a network. To use Postgres (17) instead of SQLite, use
`docker/docker-compose.postgres.yml` and set `POSTGRES_PASSWORD`.

The [self-hosting guide](docs/self-hosting.md) covers HTTPS with Caddy, Nginx or Traefik, email,
backups, upgrades and recovering access.

**Privacy:** no telemetry. The only outbound calls are for prices (CoinGecko with your key,
ExchangeRate-API and Frankfurter for ECB rates) and, if you turn it on, the AI summary. Run a
single instance: background jobs run in the server process.

### Supported environment variables

| Variable                   | Default                  | Description                                                                                       |
| -------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`             | `file:/data/clovolio.db` | `postgres://user:pass@host:5432/clovolio` for Postgres                                            |
| `ROOT_URL`                 | `http://localhost:3000`  | Public URL; `https://` enables secure cookies and HSTS                                            |
| `HOST` / `PORT`            | `0.0.0.0` / `3000`       |                                                                                                   |
| `SESSION_SECRET`           | required                 | 32+ random characters                                                                             |
| `TRUST_PROXY`              | `false`                  | `true` behind one reverse proxy; a hop count or proxy CIDRs for more                              |
| `TZ`                       | `Asia/Jakarta`           | Time zone for "which month is it" and reminders                                                   |
| `COINGECKO_API_KEY`        | none                     | Free CoinGecko Demo key; without it crypto rates are typed by hand                                |
| `FIAT_RATES_PROVIDER`      | `exchangerate-api-open`  | `none` turns fiat rate fetching off                                                               |
| `SMTP_URL` / `SMTP_FROM`   | none                     | Invites and reminders by email, e.g. `smtps://user:pass@host:465`                                 |
| `AI_API_KEY`               | none                     | Turns the optional AI monthly summary on (each owner still switches it on in Settings)            |
| `AI_PROVIDER`              | `openai`                 | `openai` (any OpenAI-compatible endpoint) or `anthropic` (Anthropic Messages API)                 |
| `AI_MODEL` / `AI_BASE_URL` | per provider             | Model and endpoint; Anthropic defaults to `claude-sonnet-5-5`, OpenAI-compatible to `gpt-4o-mini` |
| `ENABLE_FEATURE_API_DOCS`  | `false`                  | Serve OpenAPI docs at `/api/docs`                                                                 |
| `RATE_LIMIT_PER_MINUTE`    | `600`                    | Per-IP API requests per minute; login has its own stricter limit                                  |
| `LOG_LEVEL`                | `info`                   | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`                                      |

### Command line

```sh
# Forgot a password, or lost the phone and recovery codes for two-step login
docker compose -f docker/docker-compose.yml exec clovolio clovolio reset-password you@example.com
docker compose -f docker/docker-compose.yml exec clovolio clovolio reset-totp you@example.com

# Encrypted backup and restore (or --plain)
docker compose -f docker/docker-compose.yml exec -e CLOVOLIO_BACKUP_PASSPHRASE=... clovolio \
  clovolio backup --out /data/backup.json.enc
docker compose -f docker/docker-compose.yml exec -e CLOVOLIO_BACKUP_PASSPHRASE=... clovolio \
  clovolio restore /data/backup.json.enc --mode merge
```

Two-step secrets are encrypted with a key from `SESSION_SECRET`: changing it turns two-step login
off in practice, so reset it for each user with `reset-totp`.

### Upgrading

Read the [release notes](https://github.com/clovolio/clovolio/releases) first, back up, then:

```sh
git pull
docker compose -f docker/docker-compose.yml pull
docker compose -f docker/docker-compose.yml up -d
```

Migrations run on start, and with SQLite a copy of the database is kept before every upgrade
that migrates it.

## Development

See [DEVELOPMENT.md](DEVELOPMENT.md) for the workspace layout, commands and tests.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) and the
[code of conduct](CODE_OF_CONDUCT.md) first. Report security issues privately as described in
[SECURITY.md](SECURITY.md).

## License

© Clovolio contributors. Licensed under the [AGPL-3.0](LICENSE). The Clovolio name and logo are
not covered by the license.
