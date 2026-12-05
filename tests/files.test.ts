import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { isInsideRoot } from "../src/adapters/charts-root.ts";
import { existingRealPath, isMissingFile } from "../src/adapters/files.ts";
import { GitCli } from "../src/adapters/git-cli.ts";

const root = mkdtempSync(join(tmpdir(), "charts-files-"));
after(() => rmSync(root, { recursive: true, force: true }));
const file = join(root, "file.txt");
writeFileSync(file, "text\n");
const loop = join(root, "loop");
symlinkSync(loop, loop);

function failure(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  assert.fail("expected the call to throw");
}

describe("missing-file helper", () => {
  test("isMissingFile is true only for ENOENT", () => {
    assert.equal(isMissingFile(failure(() => readFileSync(join(root, "absent")))), true);
    assert.equal(isMissingFile(failure(() => readFileSync(root))), false); // EISDIR
    assert.equal(isMissingFile(new Error("plain")), false);
    assert.equal(isMissingFile(undefined), false);
  });

  test("existingRealPath returns undefined only for a missing path", () => {
    assert.equal(existingRealPath(join(root, "absent")), undefined);
    assert.equal(existingRealPath(file), existingRealPath(file));
    assert.throws(() => existingRealPath(join(file, "inside")), { code: "ENOTDIR" });
    assert.throws(() => existingRealPath(loop), { code: "ELOOP" });
  });
});

describe("narrowed file-system catches rethrow other failures", () => {
  test("isInsideRoot walks up from a missing path", () => {
    assert.equal(isInsideRoot(root, join(root, "absent", "deeper")), true);
    assert.equal(isInsideRoot(join(root, "absent"), root), false);
  });

  test("isInsideRoot rethrows a failure that is not a missing path", () => {
    assert.throws(() => isInsideRoot(root, join(file, "inside")), { code: "ENOTDIR" });
    assert.throws(() => isInsideRoot(root, loop), { code: "ELOOP" });
  });

  test("a local path check still reports a missing or non-directory path", () => {
    const git = new GitCli(root);
    assert.match(git.inspectLocalPath(join(root, "absent")).error ?? "", /^path does not exist: /);
    assert.match(git.inspectLocalPath(file).error ?? "", /^not a Git repository root: /);
    assert.match(git.inspectLocalPath(root).error ?? "", /^not a Git repository root: /);
  });
});
