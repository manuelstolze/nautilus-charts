<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/nautilus/lockup-dark.svg">
    <img src="brand/nautilus/lockup.svg" alt="Nautilus" height="120">
  </picture>
</p>

<hr/>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/lockup-dark.svg">
    <img src="brand/lockup.svg" alt="Nautilus charts" height="80">
  </picture>
</p>

Charts lists the Git repositories you work with, the systems they form, the external services they use, and how they depend on each other. A repository belongs to at most one system and one named catalog. Each machine keeps catalog and code-repository paths separately.

## Service map

```mermaid
flowchart LR
    Bridge[nautilus-bridge]
    Lookout[nautilus-lookout]
    Charts[(nautilus-charts)]

    Bridge -.->|repositories and paths| Charts
    Lookout -->|repositories, paths, default branches| Charts
```

Solid lines are required dependencies; dashed lines are optional.

Workflow modules use Charts. Today these are the Bridge and the Lookout, and Sonar is planned to use it too. The Bridge works without Charts and then asks for the target repository's local path. The Lookout reads its repositories, local paths, and default branches from Charts; it needs Charts and stops without it. Charts depends on no other module and knows nothing about them.

## Entries

Entry paths below are relative to the selected named catalog.

| Entry | Folder | Example |
| --- | --- | --- |
| System | `systems/<id>.toml` | `nautilus`, `shop` |
| Repository | `repositories/<id>.toml` | `nautilus-charts`, `shop-common-lib` |
| External | `externals/<id>.toml` | `amazon-s3` |

- One file per entry. The file name is the ID, in lowercase kebab-case, and unique across all entry types and registered catalogs.
- A repository may name its `system` and list what it `depends-on`: other repositories or externals.
- Charts derives system dependencies from repository dependencies. They are never recorded by hand.
- Repository tags come from the selected catalog's `tags.toml`.
- A Repository may set optional `install-command` and `check-command` fields. Each value must be a non-empty, one-line string of at most 200 characters. Charts stores and validates these commands but never runs them. Put longer setup steps in a script and record the command that calls it.
- Each named catalog stores its entries and tags in a separate Git repository. The Charts source repository stores no catalog entries.
- Each named catalog has one configured `origin` remote (`origin` is Git's local name for the remote address). Each machine maps catalog names to local folders. A code Repository belongs to one Named catalog, and entry IDs are unique across all catalogs.
- The catalog owner chooses where each named catalog repository lives and passes that folder as `--path`. A relative `--path` resolves against the current directory. A catalog must not lie inside the Charts root: `charts catalog create` and `charts catalog clone` refuse such a path with a usage error. For example, `--path ~/charts/services` keeps a catalog outside the Charts root.
- `depends-on` links can cross catalogs. A Repository's `system` link must name a System in the same catalog.
- Catalog locations and code-repository paths stay on each machine. Each catalog keeps its own ignored path map.
- `charts catalog list` prints each registered catalog's name, local path, and remote, and warns about each catalog that lies inside the Charts root; `--json` reports this as `inside_charts_root`. Each catalog also shows its sync state (`in-sync`, `ahead`, `behind`, `diverged`, or `unknown`), computed from local Git data without a network call; `--json` reports it as `sync`, with commit counts and `last_synced`. It works when the registry is empty.
- If no catalog is registered, commands that read or change catalog data fail with a usage error. Create or clone a named catalog first.
- A due read syncs all registered catalogs. The default interval is 15 minutes. A write syncs only the catalog it changes. Charts updates a catalog that is only behind its remote with a fast-forward. When a push is rejected because the remote has new commits, Charts rebases the unpushed local commits onto the remote branch and pushes again, at most 3 pushes in total. When the rebase hits a conflict, Charts aborts it, keeps the local commits, and `add`, `set`, and `catalog sync` fail with `sync-conflict` and the conflicting entry IDs; a conflict found on a due read is a warning. A due read also pushes the unpushed commits of an ahead or diverged catalog, so a machine that is stuck recovers on its own. Any other sync failure, such as an unreachable remote, warns and keeps local data. Charts never force-pushes. `charts check --catalog <name>` reports a diverged catalog as an error and an ahead catalog as a warning. [docs/structure.md](docs/structure.md#syncing-catalogs) has the details, and [docs/getting-started.md](docs/getting-started.md#run-charts-check-in-ci) shows how to run `charts check` in CI.
- Charts contacts only its own named catalog repositories. It never contacts or changes code repositories listed in a catalog.

```toml
# repositories/nautilus-bridge.toml
description = "Specification workflow: drafts and approves changes and delegates them to an implementation agent."
system = "nautilus"
tags = ["utility"]
depends-on = [
  { id = "nautilus-logbook", via = "npm script" },
  { id = "nautilus-charts", via = "npm script" },
  { id = "nautilus-library", via = "npm script" },
]
```

## Use

Ask an agent, for example Pi or Claude, from this repository or from [the deck](#use-the-skill-on-the-deck). The `charts` skill handles the request:

- "Where is `<repository>` on this machine?" shows the entry and its checked local path.
- "Register `<repository>` in system `<system>`" uses `charts add --catalog <name>` and checks the selected catalog.
- "Update fields on `<id>`" uses `charts set --catalog <name>` and keeps all other entry text unchanged.
- "What depends on `<id>`?" uses `charts rdeps <id> --catalog <name>` to list dependents.
- "Remove `<id>`" lists the dependents first and asks before changing anything. It never deletes the repository.

Or run the `charts` command from any folder once it is installed ([Install](#install)):

```bash
charts catalog list [--json]
charts catalog create <name> --path <folder> --remote <url>
charts catalog clone <name> --path <folder> --remote <url>
charts catalog sync <name>
charts find <text> --catalog <name> [--system <id>] [--tag <tag>] [--status <status>] [--owner <text>]
charts find <id>                 # exact ID lookup across catalogs
charts show <id> [--catalog <name>]
charts deps <id> --catalog <name>
charts rdeps <id> --catalog <name>
charts check --catalog <name>
charts add <system|repository|external> <id> --catalog <name> --data '<JSON>' [--local-path <path>] [--new-tag <name>=<description>]... [--json]
charts set <id> --catalog <name> [--data '<JSON>'] [--local-path <path>] [--new-tag <name>=<description>]... [--json]
charts describe [--json]
charts --version [--json]
```

When no catalog is registered, commands that need catalog data return a usage error that names `charts catalog create` and `charts catalog clone`. `charts catalog list` still succeeds and returns an empty list. With catalogs registered, `add`, `set`, `deps`, `rdeps`, `check`, and text searches use `--catalog`. `show <id>` and exact-ID `find <id>` can search registered catalogs without it.

`add` and `set` success results identify the entry by type and ID and report validation; they do not include a Charts store path. Catalog findings name an entry or catalog part, for example `repository shop: tag "unknown" is not defined in the tag list` or `the local paths are missing; local path checks were skipped`.

For example:

```bash
charts add system shop --catalog services --data '{"description":"Online shop system."}'
```

The `--data` value is a JSON object. JSON is a text format for structured data. Include a required `description`. Do not include an `id`; pass it as the second positional value. Use only fields defined for that entry type. Charts uses its own matching template and omits optional fields you do not supply. It does not generate IDs.

Systems and repositories may set an optional `ticket-key` for an external ticket tracker. Use 2–10 characters: an uppercase letter, then uppercase letters or digits. Ticket keys are not unique. A Repository's own value takes precedence over its System's value. If neither sets a value, no ticket key resolves. `show <repository> --json` reports the resolved value and its source as `resolved_ticket_key` and `ticket_key_source`.

Use `--local-path` only for a Repository. Charts checks the selected catalog, the local path, and its relation to a recorded remote. It reads code-repository Git data locally and does not contact the code-repository remote. The Charts skill asks the catalog owner to confirm a proposed code-repository remote before it records that remote. If a Repository needs a tag missing from the selected catalog's `tags.toml`, pass `--new-tag <name>=<description>` once for each new tag. The name and description must be non-empty. The name must be lowercase kebab-case, must not already exist in that file, and must appear in the Repository's `tags` list. A new tag that the entry does not use is rejected. The Charts skill proposes the name and description and asks the catalog owner to confirm both before using the option.

Each named catalog has its own tracked `tags.toml`. Charts appends new tag definitions without changing prior text. A named-catalog write commits its entry and tag definitions in that catalog, then syncs only that catalog. If writing or validation fails, Charts restores the entry, local path map, and `tags.toml`. The machine-local path map stays ignored and is never committed.

Use `charts set <id> --catalog <name>` to add or replace fields in a named catalog. Its `--data` value is a partial JSON object. Each named field replaces the full old value; other fields stay unchanged. `--local-path` and `--new-tag` follow the repository rules above. Charts changes only the named TOML lines, validates the destination and registered links, and restores the entry, path map, and tags when validation fails. It commits the selected catalog. A failed remote sync warns and keeps the local commit. Unsafe layouts, such as duplicate or dotted fields and TOML table sections, are refused. A request that changes nothing succeeds without writing.

Find prints one line per entry. An exact-ID Bridge lookup also returns a Repository's checked local path. Add `--json` when another tool reads a result. A sync failure prints a warning on standard error; a failed write keeps its local commit. With `--json`, a command failure prints `{"error": {"code", "message", "details"}}` and exits with 1 for a usage error, 2 for not found, 3 for a refusal, and 4 for an external failure; [docs/structure.md](docs/structure.md#errors-and-exit-codes) lists the codes. `charts check --catalog <name>` with errors exits with 3 and keeps its report as output. `charts describe --json` lists every command and error code. Catalog sync contacts only registered Charts catalog remotes. Code-repository checks use local Git data only.

## Requirements

| Needs | Without it |
| --- | --- |
| Node 26 or later | The `charts` command stops with the error code `unsupported-runtime`. The TOML files stay readable. |
| The machine-local path map | `show` reports no local path. Everything else works. |
| Git | Catalog writes (`add`, `set`), `catalog create`, and `catalog clone` fail with the error code `external`. `catalog sync` and due reads only warn and keep local data, and `check` reports errors. `find` and `show` still read the local entries. |

## Install

Homebrew installs `charts` from the Nautilus tap. First add the tap and run `brew trust` as the [tap repository](https://github.com/manuelstolze/homebrew-nautilus) describes. Then install:

```bash
brew install manuelstolze/nautilus/nautilus-charts
charts --version
```

Update with `brew upgrade nautilus-charts`, and remove with `brew uninstall nautilus-charts`.

If you linked a checkout as `~/.local/bin/charts` earlier, remove that link before or after installing with Homebrew; it can shadow the installed command.

Next, follow [docs/getting-started.md](docs/getting-started.md) to create your first named catalog with `charts catalog create`, or to clone an existing one with `charts catalog clone`, in a folder of your choice outside the Charts root. Charts stores the name-to-folder registry at `${XDG_CONFIG_HOME:-~/.config}/nautilus-charts/catalogs.json`; each machine keeps its own copy. Due reads sync all registered catalogs every 15 minutes by default. Set `CHARTS_READ_SYNC_INTERVAL_MS` to change the interval. Use `0` to sync on every read.

On a new machine, add checked-out repositories to the selected catalog's machine-local path map, `<catalog>/local/paths.toml`:

```toml
# <catalog>/local/paths.toml
nautilus-bridge = "~/code/nautilus/nautilus-bridge"
```

## Use the skill on the deck

The deck is the folder that `bridge deck init` sets up for Nautilus agent sessions. `bridge settings` shows its path, `~/nautilus` by default. After `bridge deck init`, link the `charts` skill into the deck once on each machine, for Pi (`.agents/skills`) and Claude (`.claude/skills`). Replace `<deck>` with the full path; `~` does not expand inside quotes.

```bash
ln -sfn "$(brew --prefix)/opt/nautilus-charts/libexec/.agents/skills/charts" "<deck>/.agents/skills/charts"
ln -sfn "$(brew --prefix)/opt/nautilus-charts/libexec/.agents/skills/charts" "<deck>/.claude/skills/charts"
```

Homebrew's `opt` path always points at the installed version, so the links survive `brew upgrade`. A later `bridge deck init` leaves them alone.

To develop the skill, run the same two commands with `<checkout>/.agents/skills/charts` as the first path, where `<checkout>` is the full path of your clone.

Link the skill onto the deck only, not at user level in `~/.claude/skills` or `~/.agents/skills`. It edits the catalog, which implementation agents in worktrees and sessions in unrelated repositories must not do, and you use it from the deck when the Bridge hands over a system or external.

## Development setup

This setup is for changing Charts; to use it, [install](#install) it with Homebrew.

```bash
git clone git@github.com:manuelstolze/nautilus-charts.git
cd nautilus-charts
npm ci
npm run check
node bin/charts.js --version
```

Run the checkout with `node bin/charts.js`; do not put it on `PATH`, where it would compete with the installed command. A caller that supports the `NAUTILUS_CHARTS` override, such as the Lookout, uses the checkout when you set the variable to its path.

Skills live in `.agents/skills/`. The links in `.claude/skills/` are tracked. When you add a skill, create its link with this command. Use the skill's path under `.agents/skills/` as `<path>`:

```bash
ln -s ../../.agents/skills/<path> .claude/skills/<name>
```

On Windows, enable Developer Mode and run `git config --global core.symlinks true` before cloning. Otherwise, Git checks out symlinks as text files.

## Rules

[CONSTITUTION.md](CONSTITUTION.md) holds Charts' mandatory rules, including what Charts is and is not responsible for.

## Support

Charts provides fixes for the latest release only. Older versions are not supported. The maintainer reviews issues and pull requests as time allows. There is no response-time promise.

## More

- [docs/structure.md](docs/structure.md): entry fields, IDs, status values, and the `charts` command in detail.
- [CONSTITUTION.md](CONSTITUTION.md): the mandatory rules.
- [GLOSSARY.md](GLOSSARY.md): the terms Charts uses.
- [CONTRIBUTING.md](CONTRIBUTING.md): how to change Charts.
- [LICENSE](LICENSE): terms for using Charts.
- [SECURITY.md](SECURITY.md): how to report security issues.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md): community standards and reporting.
