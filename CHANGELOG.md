# Changelog

All notable changes are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/) (0.x during beta).

## [Unreleased]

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
