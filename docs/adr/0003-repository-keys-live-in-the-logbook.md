---
status: accepted
---

# Repository keys live in the Logbook

The repository key, the short code that starts change IDs such as `NCH`, was a `key` field on Charts repository entries. The Logbook now records keys and their changes (nautilus-logbook ADR 0004), and the Bridge reads them only from there. So Charts has removed the field: it rejects `key` as an unknown field, has no `--replace-key` option, and no longer checks key form or uniqueness. The one-time script `npm run remove-keys` removes the leftover `key` lines from a catalog.

## Considered options

- **Keep `key` as a mirror of the Logbook.** Rejected: nobody reads it any more, so two copies could only drift apart, and Charts would need rules for a value it does not own.
- **Deprecate `key` first and remove it later.** Rejected: the only reader, the Bridge, had already stopped using it, so a warning phase would add code and a second change without protecting anyone.
