# ADR-0003: Decimal strings for money and rates

Status: accepted (0.1)

## Context

Amounts range from IDR in the billions to BTC with 8 decimals. Floating point loses cents and
satoshis; database numeric types differ between SQLite and Postgres.

## Decision

Amounts and rates are canonical decimal strings ("1500000.5", never exponent notation) in the API
and in TEXT columns. All arithmetic happens in `@clovolio/core` on decimal.js (40 significant
digits, half-up rounding). The UI parses input with locale rules (`1.500.000,5` in Indonesian) into
decimal strings and formats through core. `pnpm check:money` fails CI on float parsing outside
allowlisted non-money uses.

## Consequences

- SQL never sums or sorts amounts; aggregation is in core (fine at hundreds of rows a month).
  A cached totals table can be added if timeline reads get slow.
- Conversions through the USD pivot are rounded to 18 places to drop 1/x artifacts.
