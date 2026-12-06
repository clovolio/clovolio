# Changesets

Every pull request with a user-facing change adds a changeset: `pnpm changeset`, pick the bump
(patch, minor; major only with a maintainer) and write one line for the changelog.

All `@clovolio/*` packages move together (`fixed`). Packages are workspace-internal and never
published. At release time a maintainer runs `pnpm changeset version`, copies the summaries into
`CHANGELOG.md` (Keep a Changelog sections), bumps the root `package.json` to the same version,
commits, and tags `vX.Y.Z`; the tag starts `.github/workflows/release.yml`.
