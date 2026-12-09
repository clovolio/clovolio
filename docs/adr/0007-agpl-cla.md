# ADR-0007: AGPL-3.0 (CLA dropped for now)

Status: accepted; amended 2026-12-09 (see Amendment)

## Context

The project wants the self-hosted code open while a hosted edition may add private modules.

## Decision

License the code under AGPL-3.0-only. Contributors sign a Contributor License Agreement once
(via CLA Assistant) so the project can relicense contributions. The Clovolio name and logo are not
covered by the license.

## Consequences

- A legal review of the CLA and the hosted model is needed before a hosted edition launches.

## Amendment (2026-12-09)

The CLA requirement is dropped for now. Contributions are licensed under AGPL-3.0-only, the same
terms the code is offered under (inbound = outbound), and contributors keep their copyright.
Without a CLA the project cannot relicense contributed code, so a hosted edition under other
terms could only use code the maintainers own. If a CLA is introduced later, it applies only to
contributions made after that.
