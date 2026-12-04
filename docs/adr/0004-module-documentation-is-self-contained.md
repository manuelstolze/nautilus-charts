---
status: accepted
---

# Module documentation is self-contained

A reader, person or agent, may have only this repository, and a machine may run only some of the Nautilus modules, so Charts must carry everything its documentation needs. Charts's documentation therefore never mentions another Nautilus module's documentation: no link to it, no file path into another module, source and state paths included, no plain-text citation of another module's ADR by name or number, and no pointer to another module's README, glossary, skills, or other documents. Charts restates in its own words what it needs. It may name another module, its commands, and its skills, because commands are the module interface and a skill name is how an agent loads a skill, and it may link to a repository's root. Constitution rule VIII makes this binding.

Charts still keeps copies of `docs/conventions.md` and `.agents/skills/engineering/` instead of linking to them, but it owns those copies: no module is their source. A change to either may start in any module, and the same change follows in every other module's copy, in that module's own change. A "change it in another module first" line would itself name another module's document.

The rule applies from now on. Existing ADRs and constitution history entries are records and stay as written. Logbook change documents are not covered, because they describe a target repository and name its files by necessity. No automated check enforces the rule; review does, and copies that drift are fixed by hand.

## Considered options

- **Forbid any mention of another module's documentation, and restate instead (chosen).** Charts stands alone; the cost is restated text that can drift.
- **Forbid only links and paths.** Rejected: a plain-text citation still sends the reader to a document they may not have.
- **Verbatim copies with a source line.** Rejected: the source line names another module's document, and a copy kept verbatim cannot use Charts's own words or ADR links.
- **An automated check for links, paths, and phrases.** Rejected by the change owner: the rule is checked in review, and a phrase check would be brittle.
