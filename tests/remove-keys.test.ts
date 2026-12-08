import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, test } from "node:test";
import { main as charts } from "../scripts/charts.ts";
import { COMMIT_MESSAGE, main as removeKeys } from "../scripts/remove-keys.ts";
import { CatalogGitCli } from "../src/adapters/catalog-git.ts";
import { FileCatalogRegistry } from "../src/adapters/catalog-registry.ts";

// The cleanup script runs only against temporary catalogs here, never a
// catalog from the machine's registry.

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const KEYED_APP =
  '# Shop application.\ndescription = "Shop application."\n# The old change ID prefix.\nkey = "SHP"\nsystem = "shop"\n';
const KEYED_LIB =
  'name = "Shop Library"\ndescription = "Shop library."\nkey = "LIB" # copied to the Logbook\n\nsystem = "shop"\n';
const PLAIN = 'description = "Plain tool."\n';
const SYSTEM = 'description = "Shop system."\n';

let temporary: string;
let catalog: string;
let registryPath: string;

function git(...args: string[]): string {
  return execFileSync("git", ["-C", catalog, ...args], { encoding: "utf8" }).trim();
}

function commitFixture(files: Record<string, string>): void {
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(catalog, file)), { recursive: true });
    writeFileSync(join(catalog, file), text, "utf8");
  }
  git("add", "--all");
  git("-c", "user.name=Charts Test", "-c", "user.email=charts@example.com", "commit", "--quiet", "-m", "Fixture");
}

function run(...argv: string[]): { status: number; output: string[]; errors: string[] } {
  const output: string[] = [];
  const errors: string[] = [];
  const log = console.log;
  const error = console.error;
  console.log = (...values: unknown[]) => output.push(values.map(String).join(" "));
  console.error = (...values: unknown[]) => errors.push(values.map(String).join(" "));
  try {
    return { status: removeKeys(argv, REPO_ROOT, registryPath), output, errors };
  } finally {
    console.log = log;
    console.error = error;
  }
}

function check(): number {
  const log = console.log;
  const error = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    return charts(["check", "--catalog", "shop", "--json"], REPO_ROOT, registryPath);
  } finally {
    console.log = log;
    console.error = error;
  }
}

function snapshotFiles(): Record<string, string> {
  return Object.fromEntries(
    ["repositories/shop-app.toml", "repositories/shop-lib.toml", "repositories/plain.toml", "systems/shop.toml"].map(
      (file) => [file, readFileSync(join(catalog, file), "utf8")],
    ),
  );
}

beforeEach(() => {
  temporary = mkdtempSync(join(tmpdir(), "charts-remove-keys-"));
  catalog = join(temporary, "catalogs", "shop");
  registryPath = join(temporary, "config", "catalogs.json");
  const remote = join(temporary, "shop.git");
  execFileSync("git", ["init", "--bare", "--quiet", remote]);
  new CatalogGitCli().initialize(catalog, remote);
  // The script under test commits here, and a CI runner has no Git identity.
  git("config", "user.name", "Charts Test");
  git("config", "user.email", "charts@example.com");
  new FileCatalogRegistry(registryPath).register({ name: "shop", path: catalog, remote });
  writeFileSync(join(catalog, "local", "paths.toml"), "", "utf8");
  commitFixture({
    "tags.toml": 'utility = "Shared tools."\n',
    "systems/shop.toml": SYSTEM,
    "repositories/shop-app.toml": KEYED_APP,
    "repositories/shop-lib.toml": KEYED_LIB,
    "repositories/plain.toml": PLAIN,
  });
});

afterEach(() => rmSync(temporary, { recursive: true, force: true }));

describe("remove-keys script", () => {
  test("lists the keyed entries in a dry run and changes nothing", () => {
    const before = snapshotFiles();
    const head = git("rev-parse", "HEAD");
    const result = run("--catalog", "shop");
    assert.equal(result.status, 0, result.errors.join("\n"));
    assert.deepEqual(result.output, [
      "remove key SHP from shop-app",
      "remove key LIB from shop-lib",
      "Dry run: nothing was changed. Pass --apply to remove 2 key line(s).",
    ]);
    assert.ok(result.errors.some((line) => line.includes("only after NBR-0113's migration")));
    assert.deepEqual(snapshotFiles(), before);
    assert.equal(git("rev-parse", "HEAD"), head);
    assert.equal(git("status", "--porcelain"), "");
  });

  test("removes exactly the key lines in one commit, leaves check passing, and is empty on a second run", () => {
    assert.notEqual(check(), 0);
    const commits = Number(git("rev-list", "--count", "HEAD"));
    const applied = run("--catalog", "shop", "--apply");
    assert.equal(applied.status, 0, applied.errors.join("\n"));
    assert.deepEqual(applied.output, [
      "remove key SHP from shop-app",
      "remove key LIB from shop-lib",
      'Removed 2 key line(s) and committed in catalog "shop"',
    ]);

    assert.equal(Number(git("rev-list", "--count", "HEAD")), commits + 1);
    assert.equal(git("log", "-1", "--format=%s"), COMMIT_MESSAGE);
    const changed = git("diff", "--unified=0", "HEAD~1", "HEAD")
      .split("\n")
      .filter((line) => /^[+-]/.test(line) && !/^(\+\+\+|---) /.test(line));
    assert.deepEqual(changed, ['-key = "SHP"', '-key = "LIB" # copied to the Logbook']);
    assert.equal(
      readFileSync(join(catalog, "repositories/shop-app.toml"), "utf8"),
      '# Shop application.\ndescription = "Shop application."\n# The old change ID prefix.\nsystem = "shop"\n',
    );
    assert.equal(
      readFileSync(join(catalog, "repositories/shop-lib.toml"), "utf8"),
      'name = "Shop Library"\ndescription = "Shop library."\n\nsystem = "shop"\n',
    );
    assert.equal(readFileSync(join(catalog, "repositories/plain.toml"), "utf8"), PLAIN);
    assert.equal(git("status", "--porcelain"), "");
    assert.equal(check(), 0);

    const again = run("--catalog", "shop", "--apply");
    assert.equal(again.status, 0, again.errors.join("\n"));
    assert.deepEqual(again.output, ['No key lines in catalog "shop"; nothing to do']);
    assert.equal(Number(git("rev-list", "--count", "HEAD")), commits + 1);
  });

  test("restores the files when the catalog fails check after the removal", () => {
    commitFixture({ "repositories/broken-ref.toml": 'description = "Broken."\nsystem = "missing"\n' });
    const before = snapshotFiles();
    const commits = git("rev-list", "--count", "HEAD");
    const result = run("--catalog", "shop", "--apply");
    assert.equal(result.status, 3);
    assert.ok(result.errors.some((line) => line.includes('system "missing" does not name a system')));
    assert.deepEqual(snapshotFiles(), before);
    assert.equal(git("rev-list", "--count", "HEAD"), commits);
  });

  test("refuses missing, repeated, and unknown arguments and unknown catalogs", () => {
    for (const argv of [
      [],
      ["--apply"],
      ["--catalog"],
      ["--catalog", "shop", "--catalog", "shop"],
      ["--catalog", "shop", "--force"],
    ]) {
      const result = run(...argv);
      assert.equal(result.status, 1, JSON.stringify(argv));
      assert.ok(
        result.errors.some((line) => line.startsWith("usage: npm run remove-keys")),
        JSON.stringify(argv),
      );
    }
    const unknown = run("--catalog", "other");
    assert.equal(unknown.status, 2);
    assert.deepEqual(unknown.errors, ["ERROR: unknown catalog: other"]);
  });
});
