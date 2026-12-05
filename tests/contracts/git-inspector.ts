import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { GitInspector } from "../../src/commands/ports.ts";

/**
 * The local Git state an inspector starts with: repositories by name with their remotes,
 * and catalog paths that Git does not ignore. Every catalog ignores `local/`.
 */
export type GitSetup = {
  repositories?: Record<string, string[]>;
  notIgnored?: string[];
};

/** An inspector over a fresh setup, and the path it uses for a repository name. */
export type GitFactory = (setup: GitSetup) => { git: GitInspector; pathOf(name: string): string };

/**
 * The GitInspector contract: what use cases rely on from any inspector.
 * Run it against the fake and against real Git in a temporary repository.
 */
export function gitInspectorContract(name: string, makeGit: GitFactory): void {
  describe(`GitInspector contract: ${name}`, () => {
    test("accepts a repository root with a matching remote or no remote to match", () => {
      const { git, pathOf } = makeGit({ repositories: { "alpha-app": ["https://example.com/alpha-app.git"] } });
      const path = pathOf("alpha-app");
      assert.deepEqual(git.inspectLocalPath(path, "https://example.com/alpha-app.git"), {
        resolved: path,
        error: null,
      });
      assert.deepEqual(git.inspectLocalPath(path), { resolved: path, error: null });
    });

    test("matches any of the repository's remotes", () => {
      const remotes = ["https://example.com/alpha-app.git", "git@example.com:mirror/alpha-app.git"];
      const { git, pathOf } = makeGit({ repositories: { "alpha-app": remotes } });
      assert.equal(git.inspectLocalPath(pathOf("alpha-app"), remotes[1]).error, null);
    });

    test("reports a remote that the repository does not have", () => {
      const { git, pathOf } = makeGit({ repositories: { "alpha-app": ["https://example.com/alpha-app.git"] } });
      const path = pathOf("alpha-app");
      assert.deepEqual(git.inspectLocalPath(path, "https://example.com/other.git"), {
        resolved: path,
        error: 'remote does not match "https://example.com/other.git"',
      });
    });

    test("reports a path that does not exist", () => {
      const { git, pathOf } = makeGit({});
      const path = pathOf("absent");
      assert.deepEqual(git.inspectLocalPath(path, "https://example.com/absent.git"), {
        resolved: path,
        error: `path does not exist: ${path}`,
      });
    });

    test("tells ignored catalog paths from tracked ones", () => {
      const { git } = makeGit({ notIgnored: ["systems/alpha.toml"] });
      assert.deepEqual(git.isIgnored("local/paths.toml"), { ignored: true });
      assert.deepEqual(git.isIgnored("systems/alpha.toml"), { ignored: false });
    });
  });
}
