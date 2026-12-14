# Changelog

All notable changes are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- The timeline chart's "Illiquid assets" legend item shows or hides illiquid assets. Hidden, the
  chart rescales to liquid net worth alone, and the lines move smoothly between the two scales.

### Changed

- Importing a sheet fetches past rates in ranges: one Frankfurter call for all months, one
  CoinGecko range call per coin, and no CoinGecko call for months older than its 365-day window.
  Frankfurter is now called at `api.frankfurter.dev/v1`.
- The timeline keeps each saved month's total in memory (per check-in version and base currency)
  and computes each illiquid-asset growth factor once, so it no longer recomputes the whole
  history on every request. Restores and imports clear the cache.
- The compose files run the published image `ghcr.io/clovolio/clovolio:1` instead of building
  from source; `docker/docker-compose.build.yml` still builds from a checkout. Upgrades are
  `docker compose pull` then `up -d`.

### Fixed

- A failed or rate-limited coin price lookup during import is retried on the next preview instead
  of being remembered as "no rate" for a day.

### Security

- The CSRF header check, the rate limits and the session now apply to every API request,
  however its path is written (a percent-encoded path could skip them before).
- The second login step allows at most 10 wrong codes per user in 15 minutes, across all
  login tickets, not only 5 per ticket.
- First-run setup no longer hashes a password once the server is set up.
- Login and owner checks run before the request body is read, so requests without a valid
  session can no longer make the server parse large bodies.
- Many failed logins for one email from other addresses no longer lock out a browser where that
  user logged in before. A signed, HttpOnly "known device" cookie, sent only to the login route,
  lets that browser past the per-email pause; it grants nothing else. The limit per address and
  email is unchanged.

## [1.0.0] - 2026-12-09

The first release of the self-hosted edition.

### Goals and check-ins

- Goals opens with the answer (every floor safe, or which one is below), then net worth with its
  change against last month. Floor cards lead with the money above the floor and mark the floor on
  the bar; long class lists read as "4 classes". Phones keep net worth in the header with a small
  currency menu, so the goals start higher. Password fields have Show / Hide.
- Smoother motion: pages cross-fade, the net worth summary on Goals glides into the sidebar card
  (and back) between pages, loading placeholders shimmer and floor bars grow in. All of it is off
  when the system asks for reduced motion, and browsers without View Transitions switch pages as
  before.
- The browser tab shows the full Clovolio app icon (navy square, white C, gold line), clear on light
  and dark tabs.
- Floor and target goals by asset class, in BTC units, in stablecoins (USDT) or in gold by weight
  (troy ounces: PAXG and XAUT count one ounce each, gold grams by weight); targets can have a
  date, with the monthly amount needed and whether last month kept pace. Goal history keeps every
  change to an amount, date or classes with the month and an optional reason.
- Monthly check-in prefilled from last month, in one compact list with last month's value next to
  each holding, a running total and the review button always in view; rates and the note fold into
  one line each. Live conversion, and the month's rates frozen against USD, so old months never
  change. Past months can be added ("backfilled") with that month's rates where available.
- Correct a saved month: "Edit" on the saved check-in, in a Past months list and on each Timeline
  month reopens it with its values and rates; review and save as usual (floors that already have a
  plan for that month keep it), or cancel to put the saved version back. Corrected months are marked
  "Edited". While a month is open for editing, Goals offers "Finish editing" and the check-in is not
  marked due.
- Review after each check-in: a summary of the month (total, change, floors kept, targets reached),
  floors and targets with their progress and what changed since last month, and where the money for
  new holdings came from.
- Realign for each broken floor: move money back, save over 1 to 12 months, or lower the floor,
  with a required note that becomes a lesson shown again later.
- Goals page: a month summary on top (net worth, change, floors safe, targets reached, life
  events when there are any), then floors and targets in their own groups.
- Check before buying: see whether a buy breaks a floor, by how much and what is free to invest,
  as you type, in the same card as the form, with a bar per floor (now, after the buy, the floor)
  and your last lesson; log the buy or hold it in a 48-hour cooling-off. Until there are accounts
  and a saved check-in it shows the steps to get there instead of the form, and it says when there
  is no floor yet, so every buy would look safe.

### Money and history

- Platforms and holdings in any supported currency, coin or gold unit, with asset classes; close,
  reopen and mark sold. Accounts page: the total with one allocation bar for the classes you hold,
  then every platform and holding in one list, with rarer actions in a menu per row.
- Live prices: CoinGecko Demo key for coins (one batched call, at most every 30 minutes, only while
  the app is in use), daily fiat rates from ExchangeRate-API, ECB reference rates for past months,
  XAUT (Tether Gold) through CoinGecko, gold per gram and per troy ounce from PAXG, and manual
  overrides. Coin prices carry a "Price data by CoinGecko"
  credit where they are shown.
- Amount fields group digits as you type ("1,500,000.5", in Indonesian "1.500.000,5") and accept
  only digits and the decimal mark.
- Display currencies and "Show totals in"; the base currency can change without touching history.
- Timeline with headline figures (latest total, change against last month and a year ago, the
  all-time peak and the distance from it), a line of liquid net worth with illiquid assets added
  for total net worth,
  numbered event pins, markers for lowered floors, an events list with the total that month, then a
  month-by-month list with each month's total, change, life events, lowered floors and notes; life
  events are what happened and when (a name, a month and a year, past months included).
- Illiquid assets on the Accounts page: a house, car, business share or anything else you own but
  can't spend soon, with the month and value you bought it at and a yearly change (each kind
  suggests one: property +5 %, vehicle -15 %). The value follows that rate month by month; once a
  year the check-in asks whether it still holds, and a typed value restarts the line. Assets can be
  marked sold. They are in backups, never count in goals, and show on the timeline and dashboard.
  A readout above the chart shows the chosen month (click, tap, drag or arrow keys); the
  month-by-month list shows one year per page with a summary of that year.
- Spreadsheet import from .xlsx, .csv or pasted rows, in long or wide layouts, with a preview,
  saved mappings and each month's own rates (found or typed per month; a month held only in the
  base currency still keeps its rate, so it can be shown in other currencies). The first step shows an
  example sheet and offers two example .csv files to start from.
- Optional AI monthly summary: off without `AI_API_KEY` and until an owner turns it on; Settings
  shows the exact payload (totals by class and goal states, no names); notes only with a separate
  switch. Works with any OpenAI-compatible endpoint or, with `AI_PROVIDER=anthropic`, the Anthropic
  Messages API.

### Household, reminders and the app

- First-run setup, login with "keep me logged in", password change, language per member (English
  and Bahasa Indonesia).
- Household: invite by email or a single-use link that expires in 24 hours; viewers get read-only
  goals, timeline and totals, with amounts and notes shown only if the owner allows. Hidden amounts
  never leave the server. Members, pending invites and "+ Invite someone" share one card; viewer
  options are on/off switches.
- Settings in sections (General, Prices, Reminders, Backup, Security, Server), each with its own
  link, with a side menu on wide screens and tabs on phones.
- Reminders by email (SMTP) and web push: monthly check-in, weekly goals, cooling-off end, and floor
  alerts for viewers.
- Installable web app; the service worker caches the app shell only, never API responses.

### Data, backups and upgrades

- Backups in one file, encrypted by default (AES-256-GCM, Argon2id key from your passphrase);
  restore checks the file first and shows per table what is new, updated or kept, then merges or
  replaces. A one-way .xlsx export.
- SQLite by default, Postgres 17 supported; migrations run on start. Before migrations change an
  existing SQLite database, a copy is kept in `/data/backups`.
- `clovolio` CLI: `migrate`, `reset-password`, `reset-totp`, `create-user`, `seed-demo`, `backup`,
  `restore`.
- Docker image (amd64 and arm64) and compose files for SQLite and Postgres.

### Security

- Argon2id passwords, the same error for an unknown email and a wrong password, failed logins
  limited per address and per account, optional TOTP two-step login with recovery codes.
- Signed HttpOnly cookies, a CSRF header check on every change, a strict CSP with no inline scripts.
- `TRUST_PROXY` trusts a set number of proxies or given addresses, never every hop.
- Secrets, passwords, two-step codes and invite tokens are redacted from logs.
- Push subscriptions only for browser push services.
- New passwords and backup passphrases are typed twice (setup, invite, password change, backup),
  with a live strength meter and a live "match" check while typing.

### For developers

- `pnpm dev` restarts the server only when its sources change (it used to restart whenever anything
  in the repository was touched, `node_modules` included, on Windows).
- Extension API: `buildApp` plugins, features, migration folders, price providers, notifiers and
  platform sources; `mountApp` routes and UI slots (ADR-0005).

[Unreleased]: https://github.com/clovolio/clovolio/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/clovolio/clovolio/releases/tag/v1.0.0
