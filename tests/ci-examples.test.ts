import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, test } from "node:test";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

describe("CI examples", () => {
  for (const file of ["github-charts-check.yml", "gitlab-charts-check.yml"]) {
    test(`${file} reads CHARTS_CATALOGS and runs charts check`, () => {
      const path = join(REPO_ROOT, "examples", "ci", file);
      assert.equal(existsSync(path), true);
      const text = readFileSync(path, "utf8");
      assert.match(text, /CHARTS_CATALOGS: \|\n\s+services=https:\/\/example\.com\/\S+\n\s+shared=/);
      assert.match(text, /charts catalog clone "\$name"/);
      assert.match(text, /charts check --catalog "\$CHARTS_CATALOG"/);
      assert.doesNotMatch(text, /\t/);
    });
  }
});
