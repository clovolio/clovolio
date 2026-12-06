# Changelog

All notable changes are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/) (0.x during beta).

## [Unreleased]

## [0.4.0] - 2026-12-06

### Added

- Check before buying: pick what pays for a buy and see, against the latest check-in, whether a
  floor breaks, by how much, and what is free to invest; your last lesson for that goal is shown.
  Buys can be logged, or held in a 48-hour cooling-off that you confirm or cancel afterwards; the
  Goals page shows a banner while a buy is cooling off.
- Backups: one JSON file (format version 1) with every table, encrypted by default with
  AES-256-GCM and an Argon2id key from your passphrase. Restore checks the format, every value and
  every link first and shows, per table, what is new, updated or kept; then merge (newer
  `updated_at` wins, matching by id or natural key) or replace everything. Secrets, sessions and
  push endpoints are never in a backup.
- One-way .xlsx export with a sheet per table.
- CLI: `clovolio backup [--out file] [--plain]` and `clovolio restore <file> [--mode merge|replace]`.

## [0.3.0] - 2026-12-06

### Added

- Spreadsheet import: upload .xlsx or .csv, or paste from Google Sheets; map columns for a long
  layout (one row per holding per month) or a wide layout (months as columns); preview months,
  new platforms and holdings, and rows that could not be read; import creates "imported" months
  with that month's rates, or rates you type where history has none. Mappings can be saved.
- Timeline: monthly bars of liquid net worth with cumulative life events on top, markers for life
  events and lowered floors.
- Life events with month and year (past allowed), category and amount; events before the first
  check-in count in every month.
- Goal history: every change to a goal's amount, date or classes is kept with the month and an
  optional reason.
- Targets can have a date: the card shows the monthly amount needed and whether last month kept
  pace.

## [0.2.0] - 2026-12-06

### Added

- Live prices: CoinGecko Demo key for coins (one batched call, at most every 10 minutes, only while
  the app is in use), daily fiat rates from ExchangeRate-API, gold per gram derived from PAXG,
  manual overrides, and a CoinGecko usage counter.
- Review step after each check-in: totals, change, every goal's state, and where the money for new
  holdings came from (new money or moved from another holding).
- Realign step for each broken floor: move money back, save over 1 to 12 months, or lower the
  floor; a note is required and becomes a lesson shown again later.
- Check-ins for past months ("backfilled"), with that month's rates where available
  (Frankfurter / ECB for currencies, CoinGecko within its window).
- Display currencies and "Show totals in"; the base currency can change without touching history.
- Notes API, settings, and a fuller "This server" card.

## [0.1.0] - 2026-12-06

### Added

- First-run setup, login with "keep me logged in", logout, password change, language per member.
- Platforms and holdings with asset classes, any supported currency, coin or gold unit; close,
  reopen and mark sold.
- Monthly check-in for the current month, prefilled from last month, with live conversion and
  rates frozen against USD.
- Floor and target goals by asset classes, BTC units or stablecoins in USDT; goal cards,
  coach line and summary strip.
- Accounts page with allocation by class.
- English and Bahasa Indonesia.
- `clovolio` CLI: `migrate`, `reset-password`, `create-user`, `seed-demo`.
- Extension API: `buildApp` plugins, features, migration folders and platform sources;
  `mountApp` routes and UI slots; example in `examples/downstream-hello`.
- Docker image and compose files for SQLite and Postgres.
