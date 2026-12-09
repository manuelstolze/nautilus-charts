# Contributing to nautilus-charts

nautilus-charts is the system catalog of Nautilus. Read [the README](./README.md), [the constitution](./CONSTITUTION.md), [the shared conventions](./docs/conventions.md), and [the structure](./docs/structure.md) before contributing. The constitution's rules are mandatory; this guide holds Charts' own conventions.

## Scope and change discipline

- Keep changes small, focused, and easy to review.
- Read the relevant instructions, skills, templates, and documents before changing them.
- Update documentation when a change affects how the module is used.
- Check changes with commands or examples suited to the files changed.
- Do not commit credentials, secrets, personal settings, or machine-specific paths to the Charts source repository. Put named catalog entries in their own catalog repository.
- Changes to TypeScript code follow the [newspaper code structure convention](./.agents/skills/engineering/newspaper-code-structure/SKILL.md).
- Tests and process calls follow the [testing boundaries convention](./.agents/skills/engineering/testing-boundaries/SKILL.md). Charts' boundary files are `src/adapters/catalog-git.ts`, which runs Git in a named catalog, and `src/adapters/git-cli.ts`, which inspects local code-repository paths with local Git. No other file in `src` imports `node:child_process`; `tests/architecture.test.ts` enforces the list.

## Shared conventions

The skill layout and the command-line contract follow [the shared conventions](./docs/conventions.md), as [rule VII](./CONSTITUTION.md#vii-every-change-follows-the-shared-conventions) of the constitution requires. Charts owns its copy of `docs/conventions.md`, as every module owns its own: a change to it may start in any module, and the same change follows in every other module's copy in that module's own change ([ADR 0004](./docs/adr/0004-module-documentation-is-self-contained.md)). All other rules are in this guide; every module's `CONTRIBUTING.md` aligns with its branch, commit, version, tooling, repository-file, and check rules.

## Tooling

Charts uses the shared Nautilus toolchain:

| Tool | Version |
| --- | --- |
| Node | `>=26` |
| `typescript` | `^7.0.2` |
| `@types/node` | `^26.6.6` |

Every Nautilus module with a `package.json` declares at least these versions. A toolchain change may start in any module, and the same change follows in every other module, in that module's own change.

All tooling is TypeScript that Node runs directly: `tsconfig.json` sets `erasableSyntaxOnly`, so the type check (`tsc --noEmit`) rejects, for example, enums and parameter properties, and tests use `node:test`. Beyond `strict`, `tsconfig.json` sets `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch`, `noImplicitOverride`, and `exactOptionalPropertyTypes`. Add a runtime dependency only when the standard library is not enough, and commit `package-lock.json` with it. `bin/charts.js` is the `charts` command; it checks Node before it loads Charts, and the [README](./README.md#development-setup) shows how to run it from a checkout.

Oxlint lints the code type-aware with `oxlint-tsgolint`, configured in `.oxlintrc.json`, as `npm run lint`: `no-floating-promises`, with the functions of `node:test` as known-safe calls, `no-misused-promises`, `switch-exhaustiveness-check`, and the rules of ESLint's recommended set that Oxlint offers are errors, and `max-lines` warns about a file in `src` or `scripts` over 500 lines without failing the check ([ADR 0006](./docs/adr/0006-oxlint-type-aware-linting.md)).

Prettier formats the code and JSON files (`.ts`, `.js`, `.mjs`, `.json`) with a print width of 120 and its other defaults, set in `.prettierrc.json`; `.prettierignore` leaves out `package-lock.json` and `node_modules`, and Prettier does not format Markdown or YAML. Run `npm run format` to rewrite them; `npm run check` fails on an unformatted file. `.git-blame-ignore-revs` lists the format-only commits; run `git config blame.ignoreRevsFile .git-blame-ignore-revs` once so that `git blame` skips them.

A catch around a file-system call handles only the error codes it expects, such as a missing file through `isMissingFile` from `src/adapters/files.ts`, and rethrows any other. Split a try that reads a file and parses it, so the read rethrows and only the parse may fail silently. A catch around parsing alone may stay bare; every other catch that swallows errors broadly carries a one-line comment saying why.

Keep production code under `src/`, the composition root in `scripts/`, and tests under `tests/`. [docs/structure.md](./docs/structure.md#code-structure) explains the code structure.

## Repository files

Every Nautilus module has these files at its root.

| File | Holds |
| --- | --- |
| `README.md` | Getting started with the module and its own setup |
| `CONTRIBUTING.md` | The module's contributing rules, with the same sections for tooling (`Tooling`) and the documentation map (`Documentation`) |
| `AGENTS.md` | The entry point for any agent working in the repository |
| `CLAUDE.md` | A symbolic link to `AGENTS.md` |
| `CONSTITUTION.md` | The module's mandatory rules, including the rule that binds every change to `docs/conventions.md` |
| `GLOSSARY.md` | The module's terms |
| `docs/conventions.md` | The module's own copy of the [shared conventions](./docs/conventions.md) |
| `LICENSE` | The MIT license |
| `SECURITY.md` | The security policy |
| `CODE_OF_CONDUCT.md` | The code of conduct |

## Versions

The Charts version describes its commands and their contract: its commands, options, `--json` fields, and error codes ([docs/structure.md](./docs/structure.md#errors-and-exit-codes)). Check it with `charts --version`, which `charts describe --json` also reports; use the `major.minor.patch` format.

- **Major:** a command, option, output field, or error code is removed or changes its meaning.
- **Minor:** a command, option, output field, or error code is added.
- **Patch:** a change callers cannot see, such as a fix or a documentation change.

While the major version is 0, until the public release, these rules apply instead: removing a command, option, output field, or error code, or changing its meaning, raises the minor version; adding one, or a fix, raises the patch, as does any other change callers cannot see. From 1.0.0, which marks the public release, the major, minor, and patch rules above apply again.

Set the version in the merge request. The bump is its own commit, which changes only `package.json` and `package-lock.json`:

1. Edit `version` in `package.json`.
2. Run `npm install --package-lock-only` so that `package-lock.json` carries the same version.
3. Commit with `🔧 chore(<scope>): bump version to <x.y.z>`, with the scope from [Commit messages](#commit-messages).

After the merge, the [`tag-version` workflow](./.github/workflows/tag-version.yml) tags `v<version>` on `main`, only after `npm run check` passes on the pushed commit; do not tag by hand. A version that a failed check leaves untagged is tagged by the next green push to `main`, as long as `package.json` still carries it. Each new tag triggers the `notify-tap` job, which sends a release notice to the Homebrew tap. The job needs the `NAUTILUS_TAP_TOKEN` repository secret. If the notice fails, run `scripts/bump` in the tap as the manual fallback.

## Branches and merge requests

Use a branch for changes that will be shared for review, in this format:

```text
<type>/<scope>_<short-description>
```

The type is one from the [type table](#commit-messages). The short description is lowercase and hyphen-separated. The scope is the ticket, not the repository key, because repositories can share a ticket project and checks that require a tracker ticket do not accept a repository key.

For a recorded change, the scope is required. Choose it in this order:

1. The ticket ID, when one is set.
2. Otherwise, `<ticket-key>-0`, when Charts provides a ticket key.
3. Otherwise, the Logbook change ID.

For an unrecorded change or work outside a change, use the ticket named by the change owner, else `<ticket-key>-0` when Charts provides a ticket key, else `<repository-key>-0` when Charts provides a repository key. If none exists, use `<type>/<short-description>` without a scope.

```text
feat/D6Y-1234_add-external-entries
fix/D6Y-0_check-missing-path
docs/NCH-0006_explain-dependencies
```

When using a shared remote, open a merge request (a GitHub pull request) before merging. Keep it focused, explain why the change is needed, and list the checks you ran and any known limitations.

## Commit messages

Use this commit header:

```text
<emoji> <type>(<scope>): <imperative subject>
```

Any emoji is allowed, but use exactly one, and the type must be one from this table. The emoji in the table is the usual choice for its type.

| Emoji | Type | Use for |
| --- | --- | --- |
| ✨ | `feat` | A new feature |
| 🐛 | `fix` | A bug fix |
| ✏️ | `fix` | A typo or wording fix in content |
| 📝 | `docs` | Documentation-only changes |
| 💄 | `style` | Formatting changes without logic changes |
| ♻️ | `refactor` | Code restructuring without a feature or fix |
| ⚡️ | `perf` | Performance improvements |
| ✅ | `test` | Adding or updating tests |
| 🏗️ | `build` | Build-system or dependency changes |
| 👷 | `ci` | Automated check or release workflow changes |
| 🔧 | `chore` | Maintenance and tooling changes |
| ⏪️ | `revert` | Reverting an earlier change |
| 🔒️ | `security` | Security fixes |
| 🚀 | `deploy` | Deployment-related changes |

The scope is the branch scope. For a recorded change, it is the change's scope from [Branches and merge requests](#branches-and-merge-requests); when that scope differs from the change ID, keep the change ID in a `Change:` trailer. Outside a recorded change, follow the branch order: the ticket, then `<ticket-key>-0`, then `<repository-key>-0`. Never use the module name, such as `charts`, as the scope. If none exists, leave the scope out: `<emoji> <type>: <subject>`.

```text
✨ feat(NCH-0020): add rdeps command
🐛 fix(D6Y-0): report missing local path
```

Keep each commit focused. Keep the header at 72 characters or fewer, including the emoji and scope, and body lines at 72 characters or fewer. Use a command in the subject, such as `add` or `fix`, and do not end it with a period. Explain why in the body when the subject does not make it clear. A commit made without delegation needs no `Task:` trailer.

These rules cover commits in this repository. Commits that Charts makes in a named catalog follow [docs/structure.md](./docs/structure.md). A version bump is its own commit, `🔧 chore(<scope>): bump version to <x.y.z>`, as [Versions](#versions) sets out.

## Catalog entries

Each named catalog stores its entries and `tags.toml` in a separate Git repository with one configured `origin` remote. Charts commits writes in the selected catalog and syncs only that catalog after the write. It may sync all registered catalogs on a due read. It never contacts code-repository remotes. Keep the catalog registry and code-repository paths on the machine, as [rule I of the constitution](./CONSTITUTION.md#i-catalog-data-stays-owner-controlled) sets out. The catalog owner chooses each catalog's folder with `--path`; a relative path resolves against the current directory, and a catalog must not lie inside the Charts root. For example, `--path ~/charts/services` keeps a catalog outside it.

Use `charts catalog list` to see registered catalogs. If no catalog is registered, commands that read or change catalog data return a usage error that names `charts catalog create` and `charts catalog clone`. Read [docs/getting-started.md](./docs/getting-started.md) to set up a first catalog, and [docs/structure.md](./docs/structure.md) for entry types, fields, ID rules, and catalog commands. Follow the [charts skill](./.agents/skills/charts/SKILL.md) when finding or changing entries or resolving a local repository path.

Use Charts' templates in its `templates/` folder when adding entries. Catalogs do not store or override these templates. Keep one entry per file. The file name is the ID. Each named catalog has its own `tags.toml`; use only tags listed there. Keep catalog names and code-repository paths in machine-local files. Do not sync these paths.

## Skills

Charts owns its copy of the engineering skills in `.agents/skills/engineering/`; the [shared skill layout](./docs/conventions.md#skill-layout) says how a change to them follows in every other module.

[newspaper-code-structure](./.agents/skills/engineering/newspaper-code-structure/SKILL.md) and [testing-boundaries](./.agents/skills/engineering/testing-boundaries/SKILL.md) hold the code conventions that every change to TypeScript code and tests follows; `testing-boundaries` leaves the boundary files to each module's `CONTRIBUTING.md`, which for Charts is [Scope and change discipline](#scope-and-change-discipline).

`grill-me` and `grill-with-docs` are shortcuts for the catalog owner: `grill-me` calls `grilling`, and `grill-with-docs` calls `grilling` with `domain-modeling`. Agents cannot invoke them.

## Documentation

Each fact has one home. Other documents link to the home instead of copying it. Rules live in [CONSTITUTION.md](./CONSTITUTION.md), and the reasons for decisions in the [ADRs](./docs/adr/).

| Document | Purpose and audience | Home of |
| --- | --- | --- |
| [README.md](./README.md) | Getting started with Charts, for a new user | What Charts holds, its setup, and how to run its commands |
| [docs/getting-started.md](./docs/getting-started.md) | A first catalog, for a new user | Setting up a first catalog outside the Charts root |
| [docs/conventions.md](./docs/conventions.md) | Shared conventions that every Nautilus module relies on, in Charts' own copy | The skill layout and the command-line contract |
| [docs/structure.md](./docs/structure.md) | Charts' design, for contributors | Entry types, fields, ID rules, catalog commands, Charts' own error codes and command details, and the code structure |
| [docs/adr/README.md](./docs/adr/README.md) | Architecture decisions, for contributors | When to write an ADR and the list of records |
| [docs/constitution-history.md](./docs/constitution-history.md) | The constitution's history, for contributors | Earlier Sync Impact Reports and whether their follow-ups are open or closed |
| [GLOSSARY.md](./GLOSSARY.md) | Terms, for everyone | Definitions |
| [CONSTITUTION.md](./CONSTITUTION.md) | Mandatory rules, for everyone | Charts' rules, its version, and the newest Sync Impact Report |
| [AGENTS.md](./AGENTS.md) | Entry point, for any agent working in this repository; `CLAUDE.md` links to it | The Nautilus command reference |
| CONTRIBUTING.md | Charts-specific conventions, for contributors | Change discipline with the boundary files, the tooling with the compiler flags, the linter, the formatter, and the catch rule, repository files, versions, branches and merge requests, commit messages, catalog entries, skill notes, checks and testing, the merge request checklist, and this map |

## Validation

Install dependencies with `npm ci`. Every Nautilus module has a `typecheck` script (`tsc --noEmit`), a `test` script (`node --test "tests/**/*.test.ts"`), and a `check` script that runs, and stops at the first failure:

1. Any lint steps, such as ESLint or a link check.
2. The type check.
3. The tests, with the glob `tests/**/*.test.ts`.
4. The module's own command check, when it has one, such as `logbook check`.

No test asserts a fixed version of the module. Tests read the expected version from `package.json`, so a version bump needs no test change.

In Charts, `npm run check` runs `npm run format:check` and `npm run lint` as its lint steps, then the type check, the tests, and `charts describe --json` as its own command check, which runs the real command without depending on the catalogs of a machine. Run `npm run format` to fix a formatting failure. Each in-memory fake in `tests/fakes/` passes the same contract suite in `tests/contracts/` as the real adapter it replaces, run on real files or real Git in a temporary folder. Before review, run:

```bash
npm run check
git diff --check
```

Run `charts check --catalog <name>` separately to validate a named catalog, its links to other registered catalogs, tags, local paths, and code-repository remotes. The source repository stores no catalog data, so `npm run check` does not run this command. For skill, template, or documentation changes, check links and examples and exercise the changed instructions when practical. Record the checks and results when requesting review. Explain any unrelated failures.

## Merge request checklist

Before requesting review, confirm that:

- [ ] The change is limited to the required files.
- [ ] Relevant instructions, templates, and documentation are up to date.
- [ ] Checks suited to the change have been run, or missing checks are explained.
- [ ] `npm run check` passes. No user catalog entries or machine-local path files are committed to the Charts source repository.
- [ ] No credentials, personal settings, machine-specific paths, or real company, host, or repository names are included.
- [ ] The merge request lists checks, results, and known limitations.
