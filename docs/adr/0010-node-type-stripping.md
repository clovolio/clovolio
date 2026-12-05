# ADR-0010: Run the server's TypeScript directly on Node 24

Status: accepted (0.1)

## Context

Node 24 strips TypeScript types natively. A compile step for the server and the shared packages
adds build configuration, source maps and a dist layout for every workspace package.

## Decision

The server, `packages/core` and `packages/db` export and run `src/*.ts` directly. TypeScript is
limited to erasable syntax (`erasableSyntaxOnly`, no enums or parameter properties) and imports
use `.ts` extensions. `tsc --noEmit` type-checks. Only the web app is built (Vite).

## Consequences

- No server build; the Docker image copies sources and production dependencies.
- When packages are published for a downstream build, they will need a compile step (or the
  consumer must also run on Node with type stripping).
