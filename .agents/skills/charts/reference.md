# Charts reference

## Contents

- [IDs](#ids)
- [Entry fields](#entry-fields)
- [Machine-local files](#machine-local-files)
- [Set up a catalog on a machine](#set-up-a-catalog-on-a-machine)

## IDs

An ID is lowercase kebab-case, for example `shop-common-lib`. It is the entry's file name, so a file has no `id` field. A Repository ID usually equals its Git repository name. IDs are unique across Systems, Repositories, Externals, and all registered catalogs.

## Entry fields

`description` is required for every type. Omit optional fields you do not need. Unknown fields are rejected.

| Field | Types | Meaning |
| --- | --- | --- |
| `description` | all | Short purpose |
| `name` | all | Display name when it differs from the ID |
| `status` | all | `planned` (does not exist yet), `active` (default), `deprecated` (being phased out; add no new dependencies on it), or `archived` (no longer used, kept findable) |
| `owner` | System, Repository | Responsible team or person, free text |
| `ticket-key` | System, Repository | Project key in a ticket tracker: 2–10 characters, an uppercase letter, then uppercase letters or digits. Not unique. A Repository without one uses its System's |
| `system` | Repository | ID of its System, in the same catalog; omit for an independent Repository |
| `tags` | Repository | List of tags defined in the catalog's `tags.toml` |
| `remote` | Repository | Remote Git link, without credentials |
| `default-branch` | Repository | Default `main` |
| `install-command` | Repository | Command that installs dependencies |
| `check-command` | Repository | Command that checks the whole repository |
| `depends-on` | Repository | List of `{"id": "<repository or external>", "via": "<optional text, e.g. REST or npm>"}`. List only what the Repository uses in order to work; mentioning an ID is not a dependency |
| `provider` | External | Groups related Externals, for example `aws` |
| `kind` | External | Free text, for example `cloud-service` or `saas` |

An External names one specific service, not only a provider. Dependencies between Systems are derived from Repository dependencies; never record them.

## Machine-local files

Neither file is synced.

- The catalog registry maps catalog names to local folders. Read it only through `charts catalog list`.
- Each catalog's path map, `local/paths.toml` in the catalog folder, maps Repository IDs to code-repository folders on this machine, one `<id> = "<folder>"` line each. Git ignores it.

In a catalog folder, entries are `systems/<id>.toml`, `repositories/<id>.toml`, and `externals/<id>.toml`.

## Set up a catalog on a machine

Charts needs Git on `PATH`. The catalog owner chooses the folder and the remote.

First machine:

1. Ask the owner for an empty Git remote, without a README or a first commit.
2. Run `charts catalog create <name> --path <folder> --remote <url>`.
3. Run `charts check --catalog <name>`. A warning that the local paths are missing is expected until one is recorded.
4. Add the first entries. The first write pushes the catalog to the remote.

Further machine:

1. Run `charts catalog clone <name> --path <folder> --remote <url>`.
2. Record this machine's code-repository folders with `charts set <id> --catalog <name> --local-path <path>`. The path must be the root of a Git repository. `No change to repository <id>` is expected, because only the path map changes.
3. Check with `charts show <id>`, which reports `local_path_status=ok`, and `charts check --catalog <name>`.
