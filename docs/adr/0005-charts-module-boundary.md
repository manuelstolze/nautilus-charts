---
status: accepted
---

# Charts's module boundary

Charts is a record module: it keeps only its own data, the catalogs, and knows no other module. Only workflow modules, such as the Bridge, call other modules. So Charts calls no other module, reads no other module's files, and does not check IDs that other modules use; the Bridge resolves those IDs against Charts when it writes them. Each record module then gives the same answer whether or not the others are installed, and no module depends on another's folder layout.

Other modules reach Charts's data only through its commands, with text in and out: arguments, standard input, and `--json`. No path into Charts's store crosses to another module, and its output carries content, never a store path. Paths to the change owner's repositories, such as the local paths Charts resolves, are data and may cross. The reason is that modules may later run in their own containers, where no filesystem is shared, and that Charts stays the only writer of its own format.

The command is `charts`, a versioned command on `PATH` that any caller runs directly. Its version, in `package.json` and as a Git tag, is the contract's version: a removed command, option, `--json` field, or error code, or one that changes meaning, is a major change, and an addition is minor. Every failure has an error code with a category that sets the exit code, and callers branch on the code, never on the message, so the wording can change without breaking a caller. `charts describe --json` lists the commands, options, output fields, and error codes.

Constitution rules II and V state the boundary, and `docs/conventions.md` holds the shared command-line contract.

## Considered options

- **Let record modules read each other to check IDs.** Rejected: each would depend on another's folder layout, repeat the same lookup, and give different results depending on which modules a machine has.
- **Share files or store paths between modules.** Rejected: it needs a shared filesystem, and Charts would no longer be the only writer of its format.
- **Callers match on error messages.** Rejected: messages are for people and change with their wording.
