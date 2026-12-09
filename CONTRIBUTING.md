# Contributing

Thanks for helping with Clovolio.

- **Open an issue first** for anything bigger than a small fix, so we can agree on the approach.
  Issues labelled `good first issue` and `help wanted` are a good start.
- **Conventional Commits**: `type(scope): subject`, e.g. `fix(core): round pivot conversions`.
- **Tests are required.** Domain logic in `packages/core` is written test-first. API routes get
  integration tests with `app.inject()`. UI changes need to work at 1280, 390 and 320 px wide in
  English and Indonesian.
- **No money math outside `packages/core`**, and no floats for money anywhere.
- **Every UI string** goes into both `en.json` and `id.json`.
- Run `pnpm lint && pnpm typecheck && pnpm test` before opening a pull request.
- User-facing changes get a line in `CHANGELOG.md` under "Unreleased".

## License of contributions

By opening a pull request you agree that your contribution is licensed under the project's
license, [AGPL-3.0-only](LICENSE), the same terms you received the code under. You keep the
copyright to your work. There is no Contributor License Agreement (CLA) for now; if one is ever
introduced, it will apply only to contributions made after that.

## Code of conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).
