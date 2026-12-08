# Charts

Charts is the system catalog of Nautilus. It records which repositories exist, which systems they form, which external services they use, and how they depend on each other.

## Catalog entries

**System**:
A named bundle of Repositories that together form one product or platform, for example Nautilus.
_Avoid_: Project, group, collection

**Repository**:
A Git repository registered in Charts. It belongs to at most one System and one Named catalog.
_Avoid_: Repo, project, codebase

**Named catalog**:
A named set of System, Repository, and External entries, such as `services` or `legacy`. A Repository belongs to one Named catalog, and entry IDs are unique across all Named catalogs.
_Avoid_: Volume, shelf, profile

**Sync state**:
How a Named catalog's local branch relates to its remote branch: `in-sync`, `ahead` (local commits the remote lacks), `behind` (remote commits it lacks), `diverged` (both), or `unknown`. It comes from local Git data without a network call.
_Avoid_: Sync status, drift

**Sync conflict**:
A rebase of a Named catalog's unpushed commits onto its remote branch that stops because both sides changed the same lines. Charts aborts the rebase, keeps the local commits, and fails with the error code `sync-conflict`, naming the entries in conflict.
_Avoid_: Merge conflict, push failure

**Independent repository**:
A Repository that belongs to no System because it is not part of any product or platform, for example a small tool for your own use.
_Avoid_: Personal system, standalone, misc

**Ticket key**:
The uppercase code for a project in an external ticket tracker, such as `ABC` in `ABC-1234`. It may be set on a System or Repository; a Repository's own value takes precedence, and several entries may share it.
_Avoid_: Scope key, project key, ticket prefix

**External**:
A specific service outside the catalog that a Repository uses, for example Amazon S3. It names the service, not only its provider.
_Avoid_: Third party, integration, provider

**Tag**:
A label on a Repository, such as `utility` or `service`. Each Named catalog defines its allowed Tags in its own tracked `tags.toml`, and a Repository may use only those.
_Avoid_: Label, category, topic

**Status**:
The lifecycle state of an entry: `planned`, `active` (the default), `deprecated`, or `archived`. An archived entry stays in the catalog so it remains findable.
_Avoid_: State, phase, lifecycle

## Relationships

**Dependency**:
A directed connection from a Repository to another Repository or External that it uses in order to work. Only mentioning another entry's ID is not a Dependency.
_Avoid_: Reference, link, relation

**System dependency**:
A connection between two Systems that follows from the Dependencies of their Repositories. It is never recorded on its own.

## Nautilus

**Module**:
A part of Nautilus with its own repository: the Bridge, Charts, the Library, the Logbook, the Lookout, and Sonar (planned). Each Module is a Repository in the Nautilus System.
_Avoid_: Component, service

## People

**Catalog owner**:
The person who owns the Named catalogs and confirms each write an agent proposes.
_Avoid_: Owner (unqualified), user

**System owner**:
The team or person responsible for a System, recorded in its `owner` field.
_Avoid_: Owner (unqualified), maintainer

**Repository owner**:
The team or person responsible for a Repository, recorded in its `owner` field.
_Avoid_: Owner (unqualified), maintainer

**Module owner**:
The person who approves changes to a Nautilus Module's mandatory rules, its constitution. For Charts, the Module owner approves every change to `CONSTITUTION.md`.
_Avoid_: Repository owner (for this meaning), owner (unqualified)

## Machine

**Local path**:
A folder on one machine where Charts finds a Repository or a Named catalog. Each machine records its own.
_Avoid_: Checkout, working copy, clone, main local copy

**Path map**:
The machine-local file `<catalog>/local/paths.toml` of one Named catalog that maps Repository IDs to their Local paths. Git ignores it, and it is never synced.
_Avoid_: Paths file, local config

**Catalog registry**:
The machine-local list of registered Named catalogs, with each catalog's name, Local path, and remote. Read it with `charts catalog list`; it is never synced.
_Avoid_: Catalog config, catalogs file
