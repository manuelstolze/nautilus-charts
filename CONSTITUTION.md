<!--
Sync Impact Report

2.2.0 (2026-12-04)
- Version: 2.1.0 → 2.2.0
- Changed rules: VIII added. Charts's documentation never mentions
  another Nautilus module's documentation and restates what it needs
  (ADR 0004). VII now says Charts owns its copy of docs/conventions.md:
  a change to it may start in any module and follows in every other
  module's copy (ADR 0004). II and V cite Charts's own ADR 0005 instead
  of another module's ADRs; their meaning is unchanged. Module-owner
  approval came through the change owner's approval of the NCH-0027
  specification.
- Affected guidance: docs/constitution-history.md, docs/conventions.md,
  docs/adr/0004-module-documentation-is-self-contained.md,
  docs/adr/0005-charts-module-boundary.md, docs/adr/README.md,
  CONTRIBUTING.md, GLOSSARY.md, and package.json.
- Open follow-up: none.
-->

# nautilus-charts Constitution

Version 2.2.0

These are the mandatory rules for Charts. They bind every change to this repository and every agent that runs its skills. Other guidance in this repository links to these rules instead of repeating them. Other conventions, such as branch names, commit messages, and checks, are in [CONTRIBUTING.md](CONTRIBUTING.md). The shared skill layout and command-line contract are in the shared conventions that [rule VII](#vii-every-change-follows-the-shared-conventions) binds every change to.

## Rules

### I. Catalog data stays owner-controlled

Named catalogs store their entries in separate Git repositories, because entries can name private systems, internal hosts, and remotes. Charts may sync a named catalog only to remotes configured by its owner. The mapping from catalog names to local folders, and paths to code repositories, stay on each machine and are not synced. Remote links never contain credentials.

Examples in documentation, templates, and tests use neutral names such as `shop` or `example.com`, never a real company, internal host, or private repository.

### II. Charts knows no other module

Charts keeps only its own data. It calls no other module, reads no other module's files, and does not check IDs that other modules use. The Bridge resolves those IDs against Charts (ADR 0005).

### III. Charts syncs only its own catalogs

Charts may contact remote servers only to clone or sync named catalog repositories with remotes configured by their owner. It never contacts, clones, fetches, or pushes code repositories listed in a catalog. Removing an entry never deletes the listed repository or its files.

### IV. Charts stays within its responsibilities

Charts is responsible for:

- Registering, selecting, and syncing named catalogs to their configured remotes.
- Registering, finding, updating, and removing systems, repositories, and externals.
- Recording dependencies between repositories and on external services.
- Deriving dependencies between systems. They are never recorded by hand.
- Resolving a repository's local path on this machine.
- Validating entries, references, tags, local paths, and remotes.

Charts is not responsible for:

- Knowledge about systems, such as how-tos or spike results. That belongs in `nautilus-library`.
- Specifications, plans, and task lists for changes. They belong in `nautilus-logbook`.
- Checking IDs that other modules use.
- Cloning, fetching, or pushing code repositories listed in a catalog.

Work that belongs to another module goes to that module.

### V. Charts is reached only through its commands

Other modules reach Charts's data only through its commands, with text in and out: arguments, standard input, and `--json`. Its output carries content, never a path into its own store. Paths to the change owner's repositories are data, not store paths (ADR 0005).

### VI. The core does no I/O

Charts uses lean hexagonal architecture (ADR 0001). The core, in `src/domain/` and `src/commands/`, imports only other core files and does not use `console` or `process`. Files and Git are reached only through ports that the core defines, implemented by adapters in `src/adapters/`. The CLI adapter renders the data that use cases return; the core never writes output. Add a port only at a real boundary. `scripts/charts.ts` wires the adapters to the commands. A test enforces this rule.

### VII. Every change follows the shared conventions

Every change to this repository follows the [shared Nautilus conventions](docs/conventions.md): the skill layout and the command-line contract. Charts owns its copy of `docs/conventions.md`. A change that departs from them changes this copy, and the same change follows in every other module's copy in that module's own change; such a change may start in any module (ADR 0004). The conventions' content stays in that document; this rule holds only the obligation.

### VIII. The documentation is self-contained

Charts's documentation never mentions another Nautilus module's documentation. This covers links, file paths into another module, source and state paths included, plain-text citations of another module's ADRs by name or number, and pointers to another module's README, glossary, skills, or other documents. Charts restates in its own words what it needs. It may name another module, its commands, and its skills, and may link to a repository's root (ADR 0004).

Existing ADRs and the entries in `docs/constitution-history.md` stay as written. Logbook change documents are not covered.

## Governance

- This file is the only source of Charts's mandatory rules. Other documents and skills link to a rule instead of copying it.
- A rule that comes from an architecture decision names its ADR. The ADR keeps the reasons and the rejected options.
- Change these rules only through the `update-constitution` skill and with the module owner's explicit approval. That skill sets the version and adds a Sync Impact Report at the top of this file.
