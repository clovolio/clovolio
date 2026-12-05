# ADR-0004: Monthly snapshots with frozen USD-pivot rates

Status: accepted (0.1)

## Context

People track net worth monthly, usually in a spreadsheet, not as a transaction ledger. Old months
must never change when prices move or when the base currency changes.

## Decision

A check-in stores, per month, the amount of every holding in its own unit and the rate of every
unit in use as `usd_per_unit` (IDR included). Any base or display currency is derived at read time.
A check-in that uses non-base units needs rates for those units and for the base.

## Consequences

- Changing the base currency never rewrites history.
- Until price providers arrive (0.2), the check-in asks for rates in base terms
  ("1 USD in IDR") and converts them to the pivot.
