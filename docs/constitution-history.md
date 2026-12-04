# Constitution history

This file holds the earlier Sync Impact Reports of [CONSTITUTION.md](../CONSTITUTION.md), newest first. The constitution keeps only its newest report. The `update-constitution` skill moves the previous report here when it adds a new one.

Each open follow-up ends with `(open)`, or with `(closed: <change or document>)` naming what closed it. A report with no follow-up has no marker. A later change that resolves an open follow-up marks it closed.

```text
2.1.0 (2026-12-04)
- Version: 2.0.1 → 2.1.0
- Changed rules: VII added. Every change follows docs/conventions.md, the
  shared skill layout and command-line contract, and a change that
  departs from it changes that document first, in the Bridge
  (nautilus-bridge ADR 0039). The preamble keeps CONTRIBUTING.md for the
  other conventions, such as branch names, commit messages, and checks,
  and points to rule VII for the shared conventions. No other rule
  changes. Module-owner approval came through the change owner's
  approval of the NCH-0026 specification.
- Affected guidance: docs/constitution-history.md, docs/conventions.md,
  CONTRIBUTING.md, docs/structure.md, and package.json.
- Open follow-up: none.

2.0.1 (2026-12-02)
- Version: 2.0.0 → 2.0.1
- Changed rules: I no longer describes entries in the Charts source
  repository, which stores none since ADR 0002; Governance names the module
  owner as the approver. Both are clarifications with no change in meaning.
- Affected guidance: GLOSSARY.md.
- Open follow-up: none.

2.0.0 (2026-11-26)
- Version: 1.2.1 → 2.0.0
- Changed rules: I allows named catalog data in separate Git repositories and
  sync to owner-configured remotes; III allows remote Git only for named
  catalogs, not listed code repositories; IV adds catalog management and sync.
- Affected guidance: README.md, CONTRIBUTING.md, docs/structure.md,
  GLOSSARY.md, .agents/skills/charts/SKILL.md, docs/adr/README.md, and
  docs/adr/0002-named-catalogs.md.
- Open follow-up: implement named catalogs and remote sync in Charts. (closed: ADR 0002 / NCH-0017)

1.2.1 (2026-11-13)
- Version: 1.2.0 → 1.2.1
- Changed rules: rule VI reworded; terminal output is rendered by the CLI
  adapter, not reached through a core port. The meaning is unchanged.
- Affected guidance: none. The "Code structure" section of docs/structure.md
  already matches.
- Open follow-up: none.

1.2.0 (2026-11-13)
- Version: 1.1.0 → 1.2.0
- Changed rules: new rule VI. The core does no I/O; Charts uses lean hexagonal
  architecture (ADR 0001), enforced by an import test.
- Affected guidance: docs/structure.md, CONTRIBUTING.md.
- Open follow-up: the Library, Logbook, and Bridge adopt the same rule after the
  owner's review of this pilot. (closed: nautilus-library ADR 0001, nautilus-logbook
  ADR 0001, nautilus-bridge ADR 0014)

1.1.0 (2026-11-12)
- Version: 1.0.0 → 1.1.0
- Changed rules: new rule V. Other modules reach Charts's data only through its
  commands, with no store paths in its output (nautilus-bridge ADR 0006).
- Affected guidance: none.
- Open follow-up: check the JSON output for paths into the store and remove them.
  (closed: README.md "Use" and docs/structure.md "Adding entries" state that
  the output carries no Charts store path)

1.0.0 (2026-11-12)
- Version: unversioned → 1.0.0
- Changed rules: added rules I to IV. They move existing rules here from README.md and
  CONTRIBUTING.md without changing their meaning.
- Affected guidance: README.md, CONTRIBUTING.md.
- Open follow-up: none.
```
