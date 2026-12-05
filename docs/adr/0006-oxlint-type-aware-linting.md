---
status: accepted
---

# Charts lints with Oxlint's type-aware mode

Charts had no linter: `npm run check` ran only the type check, the tests, and `charts describe --json`. A forgotten `await`, a promise passed where a callback is expected, or a `switch` that misses a case passed the check, and nothing warned when a file grew too large to read. The rules that catch the first three, `no-floating-promises`, `no-misused-promises`, and `switch-exhaustiveness-check`, need type information. Charts stays on TypeScript 7, which ships no JavaScript API, and typescript-eslint supports only TypeScript below 6.1. Oxlint's type-aware mode runs on `oxlint-tsgolint`, which is built on the TypeScript 7 compiler.

So Charts lints with `oxlint --type-aware .`, configured in `.oxlintrc.json`, as `npm run lint`, the first lint step of `npm run check`:

- **The three type-aware rules are errors.** `no-floating-promises` treats the functions of `node:test`, such as `test` and `describe`, as known-safe calls, because the test runner tracks the promises they return; an un-awaited promise inside a test still fails the lint.
- **ESLint's recommended rules that Oxlint offers are errors.** `no-undef` and `no-unused-vars` apply only to JavaScript files, since the compiler checks both in TypeScript.
- **`max-lines` warns at 500 lines in `src` and `scripts`.** It is a warning, never an error: the lint runs without `--deny-warnings`, so a large file is visible without failing the check. `src/adapters/cli.ts` is over the limit and only warns.

Every finding of the first run was fixed. The only findings came from `preserve-caught-error`: five catches rethrew a new error without the caught one as its `cause`, and now attach it. The type-aware rules found nothing. The lint step takes about 0.4 seconds.

Every Nautilus module uses the same linter and the same settings, so a change to them may start in any module and follows in the others in their own changes.

## Considered options

- **Oxlint's type-aware mode on TypeScript 7 (chosen).** One fast linter with the type-aware rules and no compiler downgrade; the cost is a younger tool whose type-aware mode is newer than typescript-eslint.
- **ESLint with typescript-eslint on TypeScript 6.** Rejected: it pins Charts to a release line that is being wound down, only to run a linter.
- **ESLint without type information.** Rejected: it cannot run the three rules that catch the mistakes this change is about.
- **No linter.** Rejected: the type check does not catch floating promises, misused promises, or missed cases, and nothing would flag large files.
