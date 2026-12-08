# Changelog

## 0.1.0

- The version restarts at 0.1.0, after 4.3.1. The earlier numbers grew while Nautilus was private and say little about stability. Charts stays at 0.x until the public release, which 1.0.0 marks; [CONTRIBUTING.md](CONTRIBUTING.md#versions) states how versions move until then.
- No command, option, output field, or error code changes. The entries below and their tags stay as history.

## 4.3.0

- A rejected catalog push now rebases the unpushed local commits onto the remote branch and pushes again, at most 3 pushes in total, so concurrent writes to different entries reach the remote. Charts still never force-pushes.
- New error code `sync-conflict` (category external, exit 4). When the rebase hits a conflict, Charts aborts it, keeps the local commits, and `add`, `set`, and `catalog sync` fail with this code; `details.ids` names the entries in conflict and `details.files` the other files. Other sync failures stay warnings.
- A due read pushes the unpushed commits of an ahead or diverged catalog, so a stuck machine recovers on its own. A conflict on a due read is a warning.
- `charts catalog create` writes a tracked `.gitattributes` with `tags.toml merge=union`, so concurrent tag additions keep both lines. Existing catalogs add the line by hand, as `docs/getting-started.md` shows.
- `charts catalog list --json` adds a `sync` object (`state`, `ahead`, `behind`, `last_synced`) to each catalog, and the text output prints the state in a `SYNC` column.
- `charts check --catalog <name>` reports a diverged catalog as an error and an ahead catalog as a warning.
- Example GitHub Actions and GitLab CI workflows run `charts check`, and `docs/getting-started.md` explains CI and when to split catalogs.

## 4.2.1

- No command, option, output field, or error code changes. Contributors get stricter compiler checks, type-aware linting with Oxlint, Prettier formatting with `npm run format`, narrowed file-error handling, and contract tests that run each test fake against its real adapter.

## 4.2.0

- `charts catalog create` and `charts catalog clone` refuse a `--path` that is the Charts root or lies inside it, after resolving `..` and symbolic links, with the error code `usage`. A catalog must lie outside the Charts root.
- `charts catalog list --json` reports `inside_charts_root` for each catalog: true when its path is the Charts root or lies inside it. The text output prints one warning line for each such catalog.
