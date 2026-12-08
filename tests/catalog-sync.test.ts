import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { CatalogGitCli } from "../src/adapters/catalog-git.ts";
import { parse as parseToml } from "smol-toml";
import { ChartsError } from "../src/domain/errors.ts";

let temporary = "";
let remote = "";
const catalogGit = new CatalogGitCli();

beforeEach(() => {
  temporary = mkdtempSync(join(tmpdir(), "charts-sync-"));
  remote = join(temporary, "remote.git");
  execFileSync("git", ["init", "--bare", "--quiet", remote]);
});
afterEach(() => rmSync(temporary, { recursive: true, force: true }));

function git(path: string, ...args: string[]): string {
  return execFileSync("git", ["-C", path, ...args], { encoding: "utf8" }).trim();
}

/** A clone with an identity; the first clone also seeds the remote with the initial commit. */
function clone(name: string, seed = false): string {
  const path = join(temporary, name);
  if (seed) catalogGit.initialize(path, remote);
  else catalogGit.clone(path, remote);
  git(path, "config", "user.name", "Charts Test");
  git(path, "config", "user.email", "charts@example.com");
  if (seed) {
    catalogGit.commit(path, [], "Create the catalog");
    catalogGit.syncWrite(path, remote);
  }
  return path;
}

/** Writes a file and commits it the way a catalog write does. */
function write(path: string, file: string, text: string): void {
  mkdirSync(dirname(join(path, file)), { recursive: true });
  writeFileSync(join(path, file), text, "utf8");
  catalogGit.commit(path, [file], `Write ${file}`);
}

function remoteFile(file: string): string {
  const branch = git(remote, "symbolic-ref", "--short", "HEAD");
  return execFileSync("git", ["-C", remote, "show", `${branch}:${file}`], { encoding: "utf8" });
}

describe("catalog sync rebase and retry", () => {
  test("rebases a rejected push onto the remote so both entries reach it", () => {
    const first = clone("first", true);
    const second = clone("second");
    write(first, "systems/alpha.toml", 'description = "Alpha."\n');
    catalogGit.syncWrite(first, remote);
    write(second, "systems/beta.toml", 'description = "Beta."\n');
    // The second clone has not synced, so its push finds new remote commits.
    catalogGit.syncWrite(second, remote);
    assert.equal(remoteFile("systems/alpha.toml"), 'description = "Alpha."\n');
    assert.equal(remoteFile("systems/beta.toml"), 'description = "Beta."\n');
  });

  test("retries a push that races a write between its fetch and push", () => {
    const first = clone("first", true);
    const second = clone("second");
    write(second, "systems/beta.toml", 'description = "Beta."\n');
    write(first, "systems/alpha.toml", 'description = "Alpha."\n');
    // A pre-receive hook cannot race the fetch, so the second clone fetches before the first pushes.
    catalogGit.syncRead(second, remote);
    catalogGit.syncWrite(first, remote);
    catalogGit.syncWrite(second, remote);
    assert.ok(remoteFile("systems/alpha.toml"));
    assert.ok(remoteFile("systems/beta.toml"));
    assert.equal(git(second, "rev-parse", "HEAD"), git(remote, "rev-parse", "HEAD"));
  });

  test("stops after 3 push attempts when the remote rejects every push, and keeps the local commit", () => {
    const first = clone("first", true);
    const attempts = join(temporary, "attempts");
    const hook = join(remote, "hooks", "pre-receive");
    writeFileSync(hook, `#!/bin/sh\necho x >> "${attempts}"\nexit 1\n`, "utf8");
    chmodSync(hook, 0o755);
    // A global core.hooksPath would otherwise hide the remote's own hooks.
    git(remote, "config", "core.hooksPath", join(remote, "hooks"));
    write(first, "systems/alpha.toml", 'description = "Alpha."\n');
    const head = git(first, "rev-parse", "HEAD");
    assert.throws(() => catalogGit.syncWrite(first, remote), /rejected 3 times/);
    assert.equal(readFileSync(attempts, "utf8").trim().split("\n").length, 3);
    assert.equal(git(first, "rev-parse", "HEAD"), head);
  });

  test("keeps local data and the original error when the remote is unreachable", () => {
    const first = clone("first", true);
    write(first, "systems/alpha.toml", 'description = "Alpha."\n');
    rmSync(remote, { recursive: true, force: true });
    assert.throws(() => catalogGit.syncWrite(first, remote));
    assert.equal(existsSync(join(first, "systems", "alpha.toml")), true);
    assert.equal(git(first, "status", "--porcelain"), "");
  });
});

describe("catalog sync conflicts", () => {
  test("aborts the rebase, keeps the local commit, and names the conflicting entry", () => {
    const first = clone("first", true);
    const second = clone("second");
    write(first, "systems/alpha.toml", 'description = "Alpha."\n');
    catalogGit.syncWrite(first, remote);
    catalogGit.syncRead(second, remote);
    write(first, "systems/alpha.toml", 'description = "First edit."\n');
    catalogGit.syncWrite(first, remote);
    write(second, "systems/alpha.toml", 'description = "Second edit."\n');
    write(second, "notes.txt", "not an entry\n");
    const head = git(second, "rev-parse", "HEAD");

    const error = captured(() => catalogGit.syncWrite(second, remote));
    assert.ok(error instanceof ChartsError);
    assert.equal(error.code, "sync-conflict");
    assert.deepEqual(error.details, { ids: ["alpha"], files: [] });
    assert.equal(git(second, "rev-parse", "HEAD"), head);
    assert.equal(existsSync(join(second, ".git", "rebase-merge")), false);
    assert.equal(git(second, "status", "--porcelain"), "");
    assert.equal(remoteFile("systems/alpha.toml"), 'description = "First edit."\n');
  });

  test("names conflicting files that are not entries in details.files", () => {
    const first = clone("first", true);
    const second = clone("second");
    write(first, "notes.txt", "First.\n");
    catalogGit.syncWrite(first, remote);
    write(second, "notes.txt", "Second.\n");
    const error = captured(() => catalogGit.syncWrite(second, remote));
    assert.ok(error instanceof ChartsError);
    assert.deepEqual(error.details, { ids: [], files: ["notes.txt"] });
  });
});

function captured(action: () => void): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error("expected the action to throw");
}

describe("tags.toml union merge", () => {
  test("the first commit of a new catalog tracks .gitattributes with the union rule", () => {
    const first = clone("first", true);
    const files = git(first, "show", "--name-only", "--format=", "--root", "HEAD~0").split("\n");
    assert.ok(files.includes(".gitattributes"), files.join(","));
    assert.equal(readFileSync(join(first, ".gitattributes"), "utf8"), "tags.toml merge=union\n");
  });

  test("keeps both tags when two clones each add a different tag", () => {
    const first = clone("first", true);
    const second = clone("second");
    write(first, "tags.toml", 'alpha = "First tag."\n');
    catalogGit.syncWrite(first, remote);
    write(second, "tags.toml", 'beta = "Second tag."\n');
    catalogGit.syncWrite(second, remote);
    assert.deepEqual({ ...parseToml(remoteFile("tags.toml")) }, { alpha: "First tag.", beta: "Second tag." });
  });
});

describe("catalog sync status", () => {
  const states = () => ({
    first: clone("first", true),
    second: clone("second"),
  });

  test("reports in-sync, ahead, behind, and diverged with commit counts, without a network call", () => {
    const { first, second } = states();
    assert.deepEqual(catalogGit.syncStatus(first, remote), { state: "in-sync", ahead: 0, behind: 0 });
    write(first, "systems/alpha.toml", 'description = "Alpha."\n');
    assert.deepEqual(catalogGit.syncStatus(first, remote), { state: "ahead", ahead: 1, behind: 0 });
    catalogGit.syncWrite(first, remote);
    // The second clone has not fetched, so it cannot know the remote moved: that needs a fetch.
    assert.deepEqual(catalogGit.syncStatus(second, remote), { state: "in-sync", ahead: 0, behind: 0 });
    git(second, "fetch", "--quiet", "origin");
    assert.deepEqual(catalogGit.syncStatus(second, remote), { state: "behind", ahead: 0, behind: 1 });
    write(second, "systems/beta.toml", 'description = "Beta."\n');
    assert.deepEqual(catalogGit.syncStatus(second, remote), { state: "diverged", ahead: 1, behind: 1 });
  });

  test("is unknown for a catalog without a commit or a remote branch", () => {
    const path = join(temporary, "fresh");
    catalogGit.initialize(path, remote);
    assert.deepEqual(catalogGit.syncStatus(path, remote), { state: "unknown", ahead: null, behind: null });
    const orphan = join(temporary, "orphan");
    execFileSync("git", ["init", "--bare", "--quiet", join(temporary, "empty.git")]);
    catalogGit.initialize(orphan, join(temporary, "empty.git"));
    git(orphan, "config", "user.name", "Charts Test");
    git(orphan, "config", "user.email", "charts@example.com");
    catalogGit.commit(orphan, [], "Create the catalog");
    assert.deepEqual(catalogGit.syncStatus(orphan, join(temporary, "empty.git")), {
      state: "unknown",
      ahead: null,
      behind: null,
    });
  });
});
