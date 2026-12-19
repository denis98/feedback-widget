# Contributing

Thanks for your interest in improving `@denis98/feedback-widget`!

## Development setup

```bash
npm install
npm run dev          # tsup watch build
npm test             # vitest (unit + component + integration)
npm run typecheck    # tsc --noEmit
npm run storybook    # interactive playground at :6006
```

## Before opening a PR

Please make sure the full check suite passes:

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

- Keep the public API typed and documented (see `src/types.ts`).
- Document new options in `docs/configuration.md`; the README stays an overview.
- User-facing strings belong in `src/i18n.ts`, in every language pack.
- Add or update tests for any behavior change (`test/`).
- The default build externalizes `modern-screenshot`. Use
  `npm run build:vendored` only when producing a self-contained bundle for
  environments that cannot resolve it.

## Commit messages

Conventional Commits are appreciated (`feat:`, `fix:`, `docs:`, `chore:` …) —
they make changelog generation straightforward.

## Releasing

1. Move the entries under `[Unreleased]` in `CHANGELOG.md` to the new version.
2. Set the version with `npm version <version> --no-git-tag-version` and open a
   `chore: release <version>` PR.
