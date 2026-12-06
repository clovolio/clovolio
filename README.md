# Clovolio

**A goal-first net worth tracker you host yourself.**

Most trackers start from a dashboard of returns. Clovolio starts from the promises you make to
yourself: "never let my emergency cash drop below Rp 40 jt", "hold 0.05 BTC by 2028". Once a
month you do a short check-in, and Clovolio tells you whether every goal is still safe.

> Status: **0.1, early development.** Not ready for real use yet. Interfaces and data may change.

## Why Clovolio

- **Goals are the hero.** Floors you must not break and targets you build toward, by asset
  class (cash, bonds, stocks, gold, stablecoins, crypto, receivables), by BTC units, or by
  stablecoins in USDT.
- **Monthly, not daily.** One snapshot a month, no transaction ledger. Rates are frozen with
  each month (against USD), so history never changes when prices or your base currency do.
- **Your data stays yours.** One Docker container, SQLite by default, no telemetry.
- **English and Bahasa Indonesia.**

## Features

- Floor and target goals (by asset class, BTC units or stablecoins), with a coach line that says
  whether every floor is safe; dated targets show the monthly amount needed
- Monthly check-in prefilled from last month, with live conversion and each month's rates frozen;
  past months can be added too
- Review and realign: every broken floor gets a plan and a note you will see again
- Check before buying, with your own lesson and an optional 48-hour cooling-off
- Platforms and holdings in any supported currency, stablecoin, coin or gold unit; allocation by
  class
- Live prices (CoinGecko Demo key, ExchangeRate-API, ECB rates for past months) with manual
  overrides; display currencies and "Show totals in"
- Timeline with life events and lowered-floor markers; goal history
- Spreadsheet import (.xlsx, .csv or pasted rows; long or wide layouts; saved mappings)
- Household: invite viewers (or other owners); viewers see goals, timeline and totals read-only,
  with amounts and notes only if you allow; hidden data never leaves the server
- Reminders by email (SMTP) and web push
- Backups encrypted by default, restore with a preview, one-way .xlsx export
- Two-step login (TOTP) with recovery codes
- Optional AI monthly summary with an exact preview of what is sent
- SQLite or Postgres; a copy of the database before every upgrade that migrates it
- Installable app (PWA); English and Bahasa Indonesia; desktop sidebar and phone navigation

## Documentation

- [User guide](docs/guide/README.md)
- [Self-hosting guide](docs/self-hosting.md): HTTPS with Caddy, Nginx or Traefik, email, backups,
  upgrades and recovering access

## Privacy

No telemetry. The only outbound calls are for prices: CoinGecko (with your key), ExchangeRate-API
and Frankfurter (ECB reference rates for past months). Run a single instance: background jobs run
in the server process.

## Self-hosting

Requirements: Docker with Compose v2.24+. Images are amd64 and arm64 (32-bit arm/v7 is not
supported).

```sh
cp .env.example .env
# set SESSION_SECRET in .env, e.g. openssl rand -hex 32
docker compose -f docker/docker-compose.yml up -d
```

Open http://localhost:3000 and complete the setup. Put Clovolio behind a reverse proxy with HTTPS
(for example Caddy) before using it over a network.

To use Postgres (17) instead of SQLite:
`docker/docker-compose.postgres.yml` (also set `POSTGRES_PASSWORD`).

Forgot a password? `docker compose -f docker/docker-compose.yml exec clovolio clovolio reset-password you@example.com`

Lost the phone and the recovery codes for two-step login?
`docker compose -f docker/docker-compose.yml exec clovolio clovolio reset-totp you@example.com`.
Two-step secrets are encrypted with a key from `SESSION_SECRET`: changing it turns two-step login
off in practice (codes no longer verify), so reset it for each user with this command.

Back up from the command line (encrypted with `CLOVOLIO_BACKUP_PASSPHRASE`, or `--plain`):

```sh
docker compose -f docker/docker-compose.yml exec -e CLOVOLIO_BACKUP_PASSPHRASE=... clovolio   clovolio backup --out /data/backup.json.enc
docker compose -f docker/docker-compose.yml exec -e CLOVOLIO_BACKUP_PASSPHRASE=... clovolio   clovolio restore /data/backup.json.enc --mode merge
```

### Configuration

| Variable                                  | Default                  | Notes                                                                |
| ----------------------------------------- | ------------------------ | -------------------------------------------------------------------- |
| `DATABASE_URL`                            | `file:/data/clovolio.db` | `postgres://user:pass@host:5432/clovolio` for Postgres               |
| `ROOT_URL`                                | `http://localhost:3000`  | Public URL; `https://` enables secure cookies and HSTS               |
| `HOST` / `PORT`                           | `0.0.0.0` / `3000`       |                                                                      |
| `SESSION_SECRET`                          | required                 | 32+ random characters                                                |
| `TRUST_PROXY`                             | `false`                  | `true` behind one reverse proxy; a hop count or proxy CIDRs for more |
| `TZ`                                      | `Asia/Jakarta`           | Time zone for "which month is it" and reminders                      |
| `COINGECKO_API_KEY`                       | none                     | Free CoinGecko Demo key; without it crypto rates are typed by hand   |
| `FIAT_RATES_PROVIDER`                     | `exchangerate-api-open`  | `none` turns fiat rate fetching off                                  |
| `SMTP_URL` / `SMTP_FROM`                  | none                     | Invites and reminders by email, e.g. `smtps://user:pass@host:465`    |
| `AI_BASE_URL` / `AI_API_KEY` / `AI_MODEL` | none                     | Optional AI monthly summary                                          |
| `ENABLE_FEATURE_API_DOCS`                 | `false`                  | Serve OpenAPI docs at `/api/docs`                                    |
| `RATE_LIMIT_PER_MINUTE`                   | `600`                    | Per-IP API requests per minute; login has its own stricter limit     |
| `LOG_LEVEL`                               | `info`                   | `fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`         |

Upgrading: pull the new image and restart; migrations run on start. Back up the `/data` volume
first.

## Tech stack

Node.js 24, Fastify 5 + TypeBox, Kysely on SQLite or Postgres, Svelte 5 + Vite (single-page app
with a code-defined router), decimal.js for all money math, Paraglide for i18n, Vitest and
Playwright. See [DEVELOPMENT.md](DEVELOPMENT.md) and the decision records in [docs/adr](docs/adr).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

## License

[AGPL-3.0](LICENSE). The Clovolio name and logo are not covered by the license.
