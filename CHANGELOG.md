# Changelog

## 4.2.1

- No command, option, output field, or error code changes. Contributors get stricter compiler checks, type-aware linting with Oxlint, Prettier formatting with `npm run format`, narrowed file-error handling, and contract tests that run each test fake against its real adapter.

## 4.2.0

- `charts catalog create` and `charts catalog clone` refuse a `--path` that is the Charts root or lies inside it, after resolving `..` and symbolic links, with the error code `usage`. A catalog must lie outside the Charts root.
- `charts catalog list --json` reports `inside_charts_root` for each catalog: true when its path is the Charts root or lies inside it. The text output prints one warning line for each such catalog.
