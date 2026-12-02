# AGENTS.md

This repository is Charts, the Nautilus module that catalogs Systems, Repositories, and Externals, their dependencies, and their local paths. Rules are in [CONSTITUTION.md](CONSTITUTION.md); conventions are in [CONTRIBUTING.md](CONTRIBUTING.md); terms are in [GLOSSARY.md](GLOSSARY.md); the layout and commands are in [docs/structure.md](docs/structure.md). To find or change entries, follow the [`charts` skill](.agents/skills/charts/SKILL.md).

## Tools

The Nautilus modules are commands on `PATH`. Run `<tool> describe --json` for every command, option, output field, and error code, and pass `--json` when a command supports it.

| Tool | Holds | Scopes |
| --- | --- | --- |
| `charts` | This repository's CLI: Systems, Repositories, Externals, their dependencies, and local paths | Catalogs: `charts catalog list`. Pass `--catalog <name>` to every command except an exact-ID `show` or `find` |
| `gh`, `glab` | Merge requests on GitHub and GitLab | – |

Charts calls no other module, and it never contacts the code repositories it lists ([rules II and III](CONSTITUTION.md#rules)). Catalog entries live in their own catalog repositories, never in this one ([rule I](CONSTITUTION.md#i-catalog-data-stays-owner-controlled)).
