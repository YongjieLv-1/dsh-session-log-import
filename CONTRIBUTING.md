# Contributing

Thanks for your interest in `dsh-session-log-import`! PRs and issues are welcome.

## Getting started

- **Bug reports / feature ideas** → open an [issue](https://github.com/YongjieLv-code/dsh-session-log-import/issues).
- **Code changes** → fork, branch, commit, open a PR against `main`.

## Development notes

- `lib/client.js` (browser half) changes take effect after a browser refresh.
- `lib/index.js` (host half) changes require restarting the web profile.
- There is no compile step: the browser half is a hand-written
  `window.__ModuleLoader__.load` factory depending on the same seed modules as
  the official export bundle (`react`, `@deepseek-ai/dsh-client-runtime/client`, …).
- `npm run prepare` runs an install-time artifact integrity check.

## Style

Keep changes surgical and consistent with the existing code: plain ESM, no
build step, no new runtime dependencies unless truly necessary. Update the
bilingual READMEs (`README.md` / `README.zh.md`) when user-facing behavior
changes.

## License

By contributing you agree that your contributions are licensed under the
[MIT license](./LICENSE).
