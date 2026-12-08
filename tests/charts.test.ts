import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, test } from "node:test";
import { parse as parseToml } from "smol-toml";
import { main as runCharts } from "../scripts/charts.ts";
import { renderError } from "../src/adapters/cli.ts";
import { GitCli } from "../src/adapters/git-cli.ts";
import { CatalogGitCli } from "../src/adapters/catalog-git.ts";
import { FileCatalogRegistry } from "../src/adapters/catalog-registry.ts";
import { FileCatalogSyncState } from "../src/adapters/catalog-sync-state.ts";
import { TomlStore } from "../src/adapters/toml-store.ts";
import { checkCatalog as validateCatalog } from "../src/commands/check.ts";
import { showEntry } from "../src/commands/show.ts";
import { CatalogIndex } from "../src/domain/catalog.ts";
import { dependenciesFor, reverseDependencies } from "../src/domain/dependencies.ts";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

let temporary: string;
let root: string;
let chartsRoot: string;
let registryPath: string;

function main(argv: string[], _root?: string, _registryPath?: string, readSyncIntervalMs?: number): number {
  const arguments_ = [...argv];
  if (["find", "add", "set", "check", "deps", "rdeps"].includes(arguments_[0]) && !arguments_.includes("--catalog")) {
    arguments_.push("--catalog", "nautilus");
  }
  return runCharts(arguments_, chartsRoot, registryPath, readSyncIntervalMs);
}

function writeAt(base: string, relativePath: string, content: string): string {
  const path = join(base, relativePath);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content, "utf8");
  return path;
}

function write(relativePath: string, content: string): string {
  const path = writeAt(root, relativePath, content);
  if (!relativePath.startsWith("local/")) {
    execFileSync("git", ["-C", root, "add", "--", relativePath]);
    execFileSync("git", [
      "-C",
      root,
      "-c",
      "user.name=Charts Test",
      "-c",
      "user.email=charts@example.com",
      "commit",
      "--quiet",
      "-m",
      "Fixture update",
      "--",
      relativePath,
    ]);
  }
  return path;
}

function makeFixture(): void {
  temporary = mkdtempSync(join(tmpdir(), "charts-test-"));
  chartsRoot = join(temporary, "charts");
  root = join(temporary, "catalogs", "nautilus");
  registryPath = join(temporary, "config", "catalogs.json");
  mkdirSync(join(chartsRoot, "templates"), { recursive: true });
  for (const kind of ["system", "repository", "external"]) {
    copyFileSync(join(REPO_ROOT, `templates/${kind}.toml`), join(chartsRoot, `templates/${kind}.toml`));
  }
  const remote = join(temporary, "nautilus.git");
  execFileSync("git", ["init", "--bare", "--quiet", remote]);
  new CatalogGitCli().initialize(root, remote);
  execFileSync("git", ["-C", root, "config", "user.name", "Charts Test"]);
  execFileSync("git", ["-C", root, "config", "user.email", "charts@example.com"]);
  new FileCatalogRegistry(registryPath).register({ name: "nautilus", path: root, remote });
  write("tags.toml", 'utility = "Shared tools."\nlibrary = "Reusable code."\n');
  write("systems/alpha.toml", 'description = "Alpha system."\n');
  write("systems/beta.toml", 'description = "Beta system."\n');
  write("systems/gamma.toml", 'description = "Gamma system."\n');
  write(
    "repositories/alpha-app.toml",
    'description = "Alpha application."\nsystem = "alpha"\ntags = ["utility"]\n' +
      'depends-on = [{ id = "beta-lib", via = "npm" }, { id = "stripe", via = "API" }]\n',
  );
  write("repositories/beta-lib.toml", 'description = "Beta library."\nsystem = "beta"\ntags = ["library"]\n');
  write(
    "repositories/gamma-app.toml",
    'description = "Gamma application."\nsystem = "gamma"\ndepends-on = [{ id = "beta-lib" }]\n',
  );
  write("externals/stripe.toml", 'description = "Payment service."\n');
}

function capture<T>(action: () => T): { result: T; output: string[]; errors: string[] } {
  const output: string[] = [];
  const errors: string[] = [];
  const original = console.log;
  const originalError = console.error;
  console.log = (...values: unknown[]) => output.push(values.map(String).join(" "));
  console.error = (...values: unknown[]) => errors.push(values.map(String).join(" "));
  try {
    return { result: action(), output, errors };
  } finally {
    console.log = original;
    console.error = originalError;
  }
}

beforeEach(makeFixture);
afterEach(() => rmSync(temporary, { recursive: true, force: true }));

describe("named catalog setup", () => {
  test("initializes and clones independent catalogs with machine-local paths", () => {
    const remote = join(temporary, "catalog.git");
    execFileSync("git", ["init", "--bare", "--quiet", remote]);
    const catalogGit = new CatalogGitCli();
    const firstPath = join(temporary, "machine-a", "catalog");
    const secondPath = join(temporary, "machine-b", "catalog");

    catalogGit.initialize(firstPath, remote);
    const firstRegistry = new FileCatalogRegistry(join(temporary, "machine-a", "config", "catalogs.json"));
    firstRegistry.register({ name: "work", path: firstPath, remote });
    assert.deepEqual(firstRegistry.list(), [{ name: "work", path: firstPath, remote }]);
    assert.equal(firstRegistry.get("work")?.path, firstPath);
    assert.equal(existsSync(join(firstPath, "templates")), false);
    assert.deepEqual(new TomlStore(firstPath, chartsRoot).load().entries, []);
    assert.equal(new TomlStore(firstPath, chartsRoot).load().tagsExists, true);
    assert.deepEqual(execFileSync("git", ["-C", firstPath, "remote"], { encoding: "utf8" }).trim(), "origin");
    assert.equal(
      execFileSync("git", ["-C", firstPath, "remote", "get-url", "origin"], { encoding: "utf8" }).trim(),
      remote,
    );
    assert.equal(spawnSync("git", ["-C", firstPath, "check-ignore", "-q", "local/paths.toml"]).status, 0);
    assert.equal(spawnSync("git", ["-C", firstPath, "check-ignore", "-q", "repositories/example.toml"]).status, 1);
    writeFileSync(join(firstPath, "systems", "example.toml"), 'description = "Example system."\n', "utf8");
    writeFileSync(join(firstPath, "tags.toml"), 'utility = "Shared tools."\n', "utf8");
    assert.deepEqual(
      new TomlStore(firstPath, chartsRoot).load().entries.map((entry) => entry.id),
      ["example"],
    );
    assert.deepEqual(Object.keys(new TomlStore(firstPath, chartsRoot).load().tags), ["utility"]);

    catalogGit.clone(secondPath, remote);
    const secondRegistry = new FileCatalogRegistry(join(temporary, "machine-b", "config", "catalogs.json"));
    secondRegistry.register({ name: "work", path: secondPath, remote });
    assert.deepEqual(secondRegistry.list(), [{ name: "work", path: secondPath, remote }]);
    assert.notEqual(firstRegistry.get("work")?.path, secondRegistry.get("work")?.path);
    assert.deepEqual(new TomlStore(secondPath, chartsRoot).load().entries, []);
    assert.equal(
      execFileSync("git", ["-C", secondPath, "remote", "get-url", "origin"], { encoding: "utf8" }).trim(),
      remote,
    );
    assert.notEqual(firstRegistry.path, secondRegistry.path);
  });

  test("rejects unsafe names, credential URLs, and duplicate registrations", () => {
    const registry = new FileCatalogRegistry(join(temporary, "config", "catalogs.json"));
    assert.throws(
      () => registry.register({ name: "Bad_Name", path: temporary, remote: "https://example.com/catalog.git" }),
      /lowercase kebab-case/,
    );
    assert.throws(
      () => registry.register({ name: "work", path: temporary, remote: "https://user:token@example.com/catalog.git" }),
      /credentials/,
    );
    registry.register({ name: "work", path: temporary, remote: "https://example.com/catalog.git" });
    assert.throws(
      () => registry.register({ name: "work", path: temporary, remote: "https://example.com/catalog.git" }),
      /already registered/,
    );
    assert.throws(
      () =>
        registry.register({ name: "other", path: join(temporary, "other"), remote: "https://example.com/catalog.git" }),
      /path or remote is already registered/,
    );
    assert.throws(
      () => registry.register({ name: "other", path: temporary, remote: "https://example.com/other.git" }),
      /path or remote is already registered/,
    );
  });

  test("does not overwrite local history when catalog branches conflict", () => {
    const remote = join(temporary, "diverged.git");
    const localPath = join(temporary, "local-catalog");
    const peerPath = join(temporary, "peer-catalog");
    execFileSync("git", ["init", "--bare", "--quiet", remote]);
    const catalogGit = new CatalogGitCli();
    catalogGit.initialize(localPath, remote);
    execFileSync("git", ["-C", localPath, "config", "user.name", "Charts Test"]);
    execFileSync("git", ["-C", localPath, "config", "user.email", "charts@example.com"]);
    writeFileSync(join(localPath, "systems", "base.toml"), 'description = "Base system."\n', "utf8");
    execFileSync("git", ["-C", localPath, "add", "-A"]);
    execFileSync("git", ["-C", localPath, "commit", "--quiet", "-m", "Base catalog"]);
    execFileSync("git", ["-C", localPath, "push", "--quiet", "origin", "HEAD"]);
    const branch = execFileSync("git", ["-C", localPath, "branch", "--show-current"], { encoding: "utf8" }).trim();
    catalogGit.clone(peerPath, remote);
    execFileSync("git", ["-C", peerPath, "config", "user.name", "Charts Test"]);
    execFileSync("git", ["-C", peerPath, "config", "user.email", "charts@example.com"]);

    writeFileSync(join(localPath, "systems", "shared.toml"), 'description = "Local change."\n', "utf8");
    execFileSync("git", ["-C", localPath, "add", "systems/shared.toml"]);
    execFileSync("git", ["-C", localPath, "commit", "--quiet", "-m", "Local change"]);
    const localHead = execFileSync("git", ["-C", localPath, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

    writeFileSync(join(peerPath, "systems", "shared.toml"), 'description = "Remote change."\n', "utf8");
    execFileSync("git", ["-C", peerPath, "add", "systems/shared.toml"]);
    execFileSync("git", ["-C", peerPath, "commit", "--quiet", "-m", "Remote change"]);
    execFileSync("git", ["-C", peerPath, "push", "--quiet", "origin", "HEAD"]);
    const remoteHead = execFileSync("git", ["-C", peerPath, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();

    assert.throws(() => catalogGit.syncRead(localPath, remote));
    assert.throws(() => catalogGit.syncWrite(localPath, remote));
    assert.equal(execFileSync("git", ["-C", localPath, "rev-parse", "HEAD"], { encoding: "utf8" }).trim(), localHead);
    assert.equal(
      execFileSync("git", ["-C", remote, "rev-parse", `refs/heads/${branch}`], { encoding: "utf8" }).trim(),
      remoteHead,
    );
    assert.equal(readFileSync(join(localPath, "systems", "shared.toml"), "utf8"), 'description = "Local change."\n');
  });

  test("warns and keeps local data when a catalog write cannot reach its remote", () => {
    const path = join(temporary, "offline-catalog");
    const remote = join(temporary, "offline.git");
    const created = capture(() =>
      main(["catalog", "create", "offline", "--path", path, "--remote", remote, "--json"], root),
    );
    assert.equal(created.result, 0);
    execFileSync("git", ["-C", path, "config", "user.name", "Charts Test"]);
    execFileSync("git", ["-C", path, "config", "user.email", "charts@example.com"]);
    const read = capture(() => main(["find", "missing", "--catalog", "offline", "--json"], root, undefined, 0));
    assert.equal(read.result, 0);
    assert.match(read.errors.join("\\n"), /catalog "offline" could not sync; local data was kept/);

    const result = capture(() =>
      main(
        ["add", "system", "kept", "--catalog", "offline", "--data", '{"description":"Kept locally."}', "--json"],
        root,
      ),
    );
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 0);
    assert.equal(existsSync(join(path, "systems", "kept.toml")), true);
    assert.ok(
      payload.validation.warnings.some((warning: string) => warning.includes('catalog "offline" could not sync')),
    );
    assert.equal(execFileSync("git", ["-C", path, "status", "--porcelain"], { encoding: "utf8" }).trim(), "");
    assert.equal(existsSync(remote), false);
    const manualSync = capture(() => main(["catalog", "sync", "offline", "--json"], root));
    assert.equal(manualSync.result, 0);
    assert.ok(
      JSON.parse(manualSync.output.join("\\n")).warnings.some((warning: string) =>
        warning.includes("local data was kept"),
      ),
    );
  });

  test("creates and clones catalogs, routes scoped commands, and serves Bridge ID lookups", () => {
    const sharedRemote = join(temporary, "shared.git");
    const seedPath = join(temporary, "seed");
    execFileSync("git", ["init", "--bare", "--quiet", sharedRemote]);
    new CatalogGitCli().initialize(seedPath, sharedRemote);
    writeFileSync(
      join(seedPath, "repositories", "shared-lib.toml"),
      'description = "Shared library."\nremote = "https://example.com/shared-lib.git"\n',
      "utf8",
    );
    execFileSync("git", ["-C", seedPath, "add", "-A"]);
    execFileSync("git", [
      "-C",
      seedPath,
      "-c",
      "user.name=Charts Test",
      "-c",
      "user.email=charts@example.com",
      "commit",
      "--quiet",
      "-m",
      "Seed catalog",
    ]);
    execFileSync("git", ["-C", seedPath, "push", "--quiet", "origin", "HEAD"]);

    const workRemote = join(temporary, "work.git");
    execFileSync("git", ["init", "--bare", "--quiet", workRemote]);
    const workPath = join(temporary, "machine-a", "work");
    const sharedPath = join(temporary, "machine-a", "shared");
    const workCreated = capture(() =>
      main(["catalog", "create", "work", "--path", workPath, "--remote", workRemote, "--json"], root),
    );
    assert.equal(workCreated.result, 0);
    assert.equal(JSON.parse(workCreated.output.join("\\n")).name, "work");
    assert.equal(JSON.parse(workCreated.output.join("\\n")).path, undefined);
    execFileSync("git", ["-C", workPath, "config", "user.name", "Charts Test"]);
    execFileSync("git", ["-C", workPath, "config", "user.email", "charts@example.com"]);

    const sharedCloned = capture(() =>
      main(["catalog", "clone", "shared", "--path", sharedPath, "--remote", sharedRemote, "--json"], root),
    );
    assert.equal(sharedCloned.result, 0);
    assert.equal(JSON.parse(sharedCloned.output.join("\\n")).action, "clone");
    execFileSync("git", ["-C", sharedPath, "config", "user.name", "Charts Test"]);
    execFileSync("git", ["-C", sharedPath, "config", "user.email", "charts@example.com"]);

    const codePath = join(temporary, "shared-code");
    mkdirSync(codePath);
    execFileSync("git", ["init", "--quiet", codePath]);
    execFileSync("git", ["-C", codePath, "remote", "add", "origin", "https://example.com/shared-lib.git"]);
    mkdirSync(join(sharedPath, "local"), { recursive: true });
    writeFileSync(join(sharedPath, "local", "paths.toml"), `shared-lib = ${JSON.stringify(codePath)}\n`, "utf8");

    const added = capture(() =>
      main(
        [
          "add",
          "repository",
          "app",
          "--catalog",
          "work",
          "--data",
          JSON.stringify({
            description: "Application.",
            remote: "https://example.com/shared-lib.git",
            tags: ["utility"],
            "depends-on": [{ id: "shared-lib" }],
          }),
          "--local-path",
          codePath,
          "--new-tag",
          "utility=Shared tools.",
          "--json",
        ],
        root,
      ),
    );
    assert.equal(added.result, 0, added.output.join("\\n"));
    assert.equal(existsSync(join(workPath, "repositories", "app.toml")), true);
    assert.equal(existsSync(join(root, "repositories", "app.toml")), false);
    const firstCommitFiles = execFileSync("git", ["-C", workPath, "show", "--pretty=format:", "--name-only", "HEAD"], {
      encoding: "utf8",
    })
      .trim()
      .split("\n");
    assert.ok(firstCommitFiles.includes("repositories/app.toml"));
    assert.ok(firstCommitFiles.includes("tags.toml"));
    assert.equal(existsSync(join(workPath, "templates")), false);
    assert.equal(
      firstCommitFiles.some((file) => file.startsWith("templates/")),
      false,
    );
    const firstCommitTree = execFileSync("git", ["-C", workPath, "ls-tree", "-r", "--name-only", "HEAD"], {
      encoding: "utf8",
    })
      .trim()
      .split("\n");
    assert.equal(
      firstCommitTree.some((file) => file.startsWith("templates/")),
      false,
    );
    assert.ok(!firstCommitFiles.includes("local/paths.toml"));
    assert.equal(spawnSync("git", ["-C", workPath, "check-ignore", "-q", "local/paths.toml"]).status, 0);

    const duplicate = capture(() =>
      main(
        ["add", "system", "shared-lib", "--catalog", "work", "--data", '{"description":"Duplicate."}', "--json"],
        root,
      ),
    );
    assert.equal(duplicate.result, 3);
    assert.equal(existsSync(join(workPath, "systems", "shared-lib.toml")), false);

    const updated = capture(() =>
      main(["set", "app", "--catalog", "work", "--data", '{"description":"Updated application."}', "--json"], root),
    );
    assert.equal(updated.result, 0);
    assert.equal(
      parseToml(readFileSync(join(workPath, "repositories", "app.toml"), "utf8")).description,
      "Updated application.",
    );
    const updateCommitFiles = execFileSync("git", ["-C", workPath, "show", "--pretty=format:", "--name-only", "HEAD"], {
      encoding: "utf8",
    })
      .trim()
      .split("\n");
    assert.deepEqual(updateCommitFiles, ["repositories/app.toml"]);

    const scopedFind = capture(() => main(["find", "Updated application", "--catalog", "work", "--json"], root));
    assert.deepEqual(
      JSON.parse(scopedFind.output.join("\\n")).entries.map((entry: { id: string }) => entry.id),
      ["app"],
    );
    const bridgeFind = capture(() => runCharts(["find", "shared-lib", "--json"], chartsRoot, registryPath));
    const bridgeEntry = JSON.parse(bridgeFind.output.join("\\n")).entries[0];
    assert.equal(bridgeEntry.id, "shared-lib");
    assert.equal(bridgeEntry.local_path, codePath);
    assert.equal(bridgeEntry.local_path_status, "ok");
    const bridgeShow = capture(() => main(["show", "shared-lib", "--json"], root));
    assert.equal(JSON.parse(bridgeShow.output.join("\\n")).local_path, codePath);
    // "work" sorts after "shared", so its paths are not the primary snapshot's.
    const laterCatalogShow = JSON.parse(capture(() => main(["show", "app", "--json"], root)).output.join("\\n"));
    assert.equal(laterCatalogShow.local_path, codePath);
    assert.equal(laterCatalogShow.local_path_status, "ok");
    const manualSync = capture(() => main(["catalog", "sync", "work", "--json"], root));
    assert.equal(manualSync.result, 0);
    assert.equal(JSON.parse(manualSync.output.join("\\n")).action, "sync");

    const listed = capture(() => main(["catalog", "list", "--json"], root));
    assert.equal(listed.result, 0);
    const listedCatalogs = JSON.parse(listed.output.join("\\n")).catalogs as Array<{ sync: unknown }>;
    for (const catalog of listedCatalogs) {
      assert.deepEqual(Object.keys(catalog.sync as object), ["state", "ahead", "behind", "last_synced"]);
    }
    assert.deepEqual(
      listedCatalogs.map(({ sync, ...rest }) => (void sync, rest)),
      [
        {
          name: "nautilus",
          path: root,
          remote: execFileSync("git", ["-C", root, "remote", "get-url", "origin"], { encoding: "utf8" }).trim(),
          inside_charts_root: false,
        },
        { name: "shared", path: sharedPath, remote: sharedRemote, inside_charts_root: false },
        { name: "work", path: workPath, remote: workRemote, inside_charts_root: false },
      ],
    );
    const listedText = capture(() => main(["catalog", "list"], root));
    assert.equal(listedText.result, 0);
    assert.deepEqual(listedText.errors, []);
    assert.deepEqual(listedText.output, [
      "NAME\tPATH\tREMOTE\tSYNC",
      `nautilus\t${root}\t${execFileSync("git", ["-C", root, "remote", "get-url", "origin"], { encoding: "utf8" }).trim()}\tunknown`,
      `shared\t${sharedPath}\t${sharedRemote}\tin-sync`,
      `work\t${workPath}\t${workRemote}\tin-sync`,
    ]);

    const missingCatalog = capture(() =>
      runCharts(
        ["add", "system", "no-catalog", "--data", '{"description":"No catalog."}', "--json"],
        chartsRoot,
        registryPath,
      ),
    );
    assert.equal(missingCatalog.result, 1);
    assert.match(JSON.parse(missingCatalog.output.join("\\n")).error.message, /--catalog is required/);
  });

  test("refuses catalog paths at or inside the Charts root and creates nothing", () => {
    const remote = join(temporary, "guarded.git");
    execFileSync("git", ["init", "--bare", "--quiet", remote]);
    const outside = join(temporary, "outside");
    mkdirSync(outside);
    symlinkSync(chartsRoot, join(temporary, "charts-link"));
    const registryBefore = readFileSync(registryPath, "utf8");
    const rootEntries = execFileSync("ls", ["-A", chartsRoot], { encoding: "utf8" });
    const cases: Array<{ label: string; path: string; created: string }> = [
      { label: "root", path: chartsRoot, created: chartsRoot },
      { label: "child", path: join(chartsRoot, "x", "work"), created: join(chartsRoot, "x") },
      { label: "dot-dot", path: join("..", "charts", "work"), created: join(chartsRoot, "work") },
      { label: "symbolic link", path: join(temporary, "charts-link", "work"), created: join(chartsRoot, "work") },
    ];
    const originalCwd = process.cwd();
    process.chdir(outside);
    try {
      for (const action of ["create", "clone"]) {
        for (const { label, path, created } of cases) {
          const argv = ["catalog", action, "work", "--path", path, "--remote", remote];
          const json = capture(() => runCharts([...argv, "--json"], chartsRoot, registryPath));
          assert.equal(json.result, 1, `${action} ${label}`);
          const error = JSON.parse(json.output.join("\n")).error;
          assert.equal(error.code, "usage", `${action} ${label}`);
          assert.match(error.message, /a catalog must not lie inside the Charts root/);
          const text = capture(() => runCharts(argv, chartsRoot, registryPath));
          assert.equal(text.result, 1, `${action} ${label}`);
          assert.match([...text.output, ...text.errors].join("\n"), /a catalog must not lie inside the Charts root/);
          if (created !== chartsRoot) assert.equal(existsSync(created), false, `${action} ${label}`);
          assert.equal(existsSync(join(chartsRoot, ".git")), false, `${action} ${label}`);
          assert.equal(execFileSync("ls", ["-A", chartsRoot], { encoding: "utf8" }), rootEntries);
          assert.equal(readFileSync(registryPath, "utf8"), registryBefore, `${action} ${label}`);
        }
      }
    } finally {
      process.chdir(originalCwd);
    }
  });

  test("flags a registered catalog inside the Charts root and still reads it", () => {
    const insidePath = join(chartsRoot, "catalogs", "inner");
    const insideRemote = join(temporary, "inner.git");
    execFileSync("git", ["init", "--bare", "--quiet", insideRemote]);
    new CatalogGitCli().initialize(insidePath, insideRemote);
    writeFileSync(join(insidePath, "systems", "inner.toml"), 'description = "Inner system."\n', "utf8");
    execFileSync("git", ["-C", insidePath, "add", "-A"]);
    execFileSync("git", [
      "-C",
      insidePath,
      "-c",
      "user.name=Charts Test",
      "-c",
      "user.email=charts@example.com",
      "commit",
      "--quiet",
      "-m",
      "Seed catalog",
    ]);
    new FileCatalogRegistry(registryPath).register({ name: "inner", path: insidePath, remote: insideRemote });
    const outsideRemote = execFileSync("git", ["-C", root, "remote", "get-url", "origin"], { encoding: "utf8" }).trim();

    const listed = capture(() => runCharts(["catalog", "list", "--json"], chartsRoot, registryPath));
    assert.equal(listed.result, 0);
    assert.deepEqual(
      JSON.parse(listed.output.join("\n")).catalogs.map(({ sync, ...rest }: { sync: unknown }) => (void sync, rest)),
      [
        { name: "inner", path: insidePath, remote: insideRemote, inside_charts_root: true },
        { name: "nautilus", path: root, remote: outsideRemote, inside_charts_root: false },
      ],
    );
    const listedText = capture(() => runCharts(["catalog", "list"], chartsRoot, registryPath));
    assert.equal(listedText.result, 0);
    assert.deepEqual(listedText.output, [
      "NAME\tPATH\tREMOTE\tSYNC",
      `inner\t${insidePath}\t${insideRemote}\tunknown`,
      `nautilus\t${root}\t${outsideRemote}\tunknown`,
    ]);
    assert.deepEqual(listedText.errors, [
      "WARNING: catalog inner lies inside the Charts root; a catalog must lie outside it",
    ]);

    const found = capture(() =>
      runCharts(["find", "Inner", "--catalog", "inner", "--json"], chartsRoot, registryPath, 60_000),
    );
    assert.equal(found.result, 0, found.output.join("\n"));
    assert.deepEqual(
      JSON.parse(found.output.join("\n")).entries.map((entry: { id: string }) => entry.id),
      ["inner"],
    );
    const shown = capture(() =>
      runCharts(["show", "inner", "--catalog", "inner", "--json"], chartsRoot, registryPath, 60_000),
    );
    assert.equal(shown.result, 0, shown.output.join("\n"));
    assert.equal(JSON.parse(shown.output.join("\n")).id, "inner");
    const described = JSON.parse(
      capture(() => runCharts(["describe", "--json"], chartsRoot, registryPath)).output.join("\n"),
    );
    const catalogCommand = described.commands.find((command: { name: string }) => command.name === "catalog");
    assert.match(catalogCommand.output.fields.catalogs, /inside_charts_root/);
  });

  test("registers the absolute path of a relative catalog path outside the Charts root", () => {
    const remote = join(temporary, "relative.git");
    const cwd = join(temporary, "cwd");
    mkdirSync(cwd);
    const originalCwd = process.cwd();
    process.chdir(cwd);
    try {
      const created = capture(() =>
        runCharts(
          ["catalog", "create", "work", "--path", join("..", "data", "work"), "--remote", remote, "--json"],
          chartsRoot,
          registryPath,
        ),
      );
      assert.equal(created.result, 0, created.output.join("\n"));
    } finally {
      process.chdir(originalCwd);
    }
    const expected = join(temporary, "data", "work");
    assert.equal(existsSync(join(expected, ".git")), true);
    assert.equal(new FileCatalogRegistry(registryPath).get("work")?.path, realpathSync(expected));
  });
});

describe("catalog validation", () => {
  test("reports migrate as an unknown command", () => {
    const result = capture(() => runCharts(["migrate", "x", "--catalog", "y", "--json"], chartsRoot, registryPath));
    assert.equal(result.result, 1);
    const error = JSON.parse(result.output.join("\\n")).error;
    assert.equal(error.code, "usage");
    assert.match(error.message, /^usage: charts </);
    assert.doesNotMatch(error.message, /migrate/);
  });

  test("requires a named catalog before commands read catalog data", () => {
    const emptyRegistry = join(temporary, "empty-config", "catalogs.json");
    const cases = [
      ["find", "--catalog", "x", "--json"],
      ["add", "system", "new-system", "--data", '{"description":"New."}', "--json"],
      ["check", "--json"],
    ];
    for (const arguments_ of cases) {
      const result = capture(() => runCharts(arguments_, chartsRoot, emptyRegistry));
      assert.equal(result.result, 1, arguments_.join(" "));
      const error = JSON.parse(result.output.join("\\n")).error;
      assert.equal(error.code, "usage");
      assert.match(error.message, /charts catalog create/);
      assert.match(error.message, /charts catalog clone/);
    }
    const listed = capture(() => runCharts(["catalog", "list", "--json"], chartsRoot, emptyRegistry));
    assert.equal(listed.result, 0);
    assert.deepEqual(JSON.parse(listed.output.join("\\n")), { catalogs: [] });
    const listedText = capture(() => runCharts(["catalog", "list"], chartsRoot, emptyRegistry));
    assert.equal(listedText.result, 0);
    assert.deepEqual(listedText.output, ["No catalogs registered."]);
  });

  test("accepts a missing local paths file", () => {
    const result = validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) });
    assert.deepEqual(result.errors, []);
    assert.ok(result.warnings.some((warning) => warning.includes("the local paths are missing")));
  });

  test("keeps store paths out of add, set, and check output", () => {
    writeFileSync(join(root, ".gitignore"), "/local/paths.toml\n", "utf8");
    write("systems/broken.toml", "description = [\n");
    assert.ok(
      validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) }).errors.some((error) =>
        error.includes("system broken: invalid TOML"),
      ),
    );
    const checked = capture(() => main(["check", "--json"], root));
    assert.equal(checked.result, 3, checked.output.join("\\n"));
    assert.match(checked.output.join("\\n"), /system broken: invalid TOML/);

    const addArguments = ["add", "repository", "new-repo", "--data", '{"description":"New repository."}'];
    const setArguments = ["set", "alpha-app", "--data", '{"description":"Updated application."}'];
    for (const json of [false, true]) {
      const format = json ? "--json" : undefined;
      for (const arguments_ of [addArguments, setArguments, ["check"]]) {
        const result = capture(() => main(format ? [...arguments_, format] : arguments_, root));
        assert.equal(result.result, 3, `${arguments_.join(" ")}: ${[...result.output, ...result.errors].join("\n")}`);
        const output = [...result.output, ...result.errors].join("\n");
        assert.match(output, /system broken: invalid TOML/);
        assert.match(output, /the local paths are missing/);
        assert.doesNotMatch(output, /\.toml|(?:repositories|systems|externals|local)\//);
      }
    }
    rmSync(join(root, "systems/broken.toml"), { force: true });
    for (const [id, format] of [
      ["new-system-text", undefined],
      ["new-system-json", "--json"],
    ] as const) {
      const added = capture(() =>
        main(
          format
            ? ["add", "system", id, "--data", '{"description":"New system."}', format]
            : ["add", "system", id, "--data", '{"description":"New system."}'],
          root,
        ),
      );
      assert.equal(added.result, 0);
      assert.doesNotMatch(
        [...added.output, ...added.errors].join("\n"),
        /\.toml|(?:repositories|systems|externals|local)\//,
      );
    }
  });

  test("reports invalid TOML, unknown fields, and missing required fields", () => {
    write("systems/broken.toml", "description = [\n");
    write("systems/unknown.toml", 'description = "Extra field."\nextra = true\n');
    write("externals/no-description.toml", 'provider = "vendor"\n');
    const { errors } = validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) });
    assert.ok(errors.some((error) => error.includes("system broken: invalid TOML")));
    assert.ok(errors.some((error) => error.includes("unknown field(s): extra")));
    assert.ok(errors.some((error) => error.includes("missing required field: description")));
  });

  test("checks kebab-case IDs and uniqueness across entry types", () => {
    write("repositories/Bad_ID.toml", 'description = "Bad ID."\n');
    write("repositories/shared-id.toml", 'description = "A repository."\n');
    write("externals/shared-id.toml", 'description = "An external."\n');
    const { errors } = validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) });
    assert.ok(errors.some((error) => error.includes('ID "Bad_ID" is not lowercase kebab-case')));
    assert.ok(errors.some((error) => error.includes('duplicate ID "shared-id"')));
  });

  test("checks status values and tags", () => {
    write(
      "repositories/alpha-app.toml",
      'description = "Alpha application."\nsystem = "alpha"\nstatus = "paused"\ntags = ["unknown"]\n',
    );
    const { errors } = validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) });
    assert.ok(errors.some((error) => error.includes('invalid status "paused"')));
    assert.ok(errors.some((error) => error.includes('tag "unknown" is not defined')));
  });

  test("checks system references, dependency references, and self-dependencies", () => {
    write(
      "repositories/alpha-app.toml",
      'description = "Alpha application."\nsystem = "missing-system"\n' +
        'depends-on = [{ id = "alpha-app" }, { id = "missing-repo" }, { id = "beta-lib", extra = true, via = 4 }]\n',
    );
    const { errors } = validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) });
    assert.ok(errors.some((error) => error.includes('system "missing-system" does not name a system')));
    assert.ok(errors.some((error) => error.includes("cannot point to the same repository")));
    assert.ok(errors.some((error) => error.includes('ID "missing-repo" does not exist in any registered catalog')));
    assert.ok(errors.some((error) => error.includes("unknown field(s): extra")));
    assert.ok(errors.some((error) => error.includes("via must be a string")));
  });

  test("warns on dependencies to deprecated and archived entries", () => {
    write("repositories/beta-lib.toml", 'description = "Beta library."\nstatus = "deprecated"\n');
    write("externals/old-api.toml", 'description = "Retired API."\nstatus = "archived"\n');
    write("repositories/old-lib.toml", 'description = "Archived library."\nstatus = "archived"\n');
    write(
      "repositories/alpha-app.toml",
      'description = "Alpha application."\nsystem = "alpha"\n' +
        'depends-on = [{ id = "beta-lib" }, { id = "old-lib" }, { id = "old-api" }]\n',
    );
    const result = validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) });
    assert.deepEqual(result.errors, []);
    assert.ok(result.warnings.some((warning) => warning.includes('deprecated entry "beta-lib"')));
    assert.ok(result.warnings.some((warning) => warning.includes('archived entry "old-lib"')));
    assert.ok(result.warnings.some((warning) => warning.includes('archived entry "old-api"')));
  });

  test("checks missing paths, non-Git paths, remotes, and credentials", () => {
    const nonRepo = join(root, "not-a-repository");
    const work = join(root, "work-repository");
    mkdirSync(nonRepo);
    mkdirSync(work);
    execFileSync("git", ["init", "-q", work]);
    write("repositories/alpha-app.toml", 'description = "Alpha."\nremote = "https://user:token@example/repo.git"\n');
    write("repositories/gamma-app.toml", 'description = "Gamma."\nremote = "ssh://example/gamma.git"\n');
    write(
      "local/paths.toml",
      `alpha-app = "${nonRepo}"\nbeta-lib = "${join(root, "absent")}"\ngamma-app = "${work}"\n`,
    );
    const { errors } = validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) });
    assert.ok(errors.some((error) => error.includes("not a Git repository root")));
    assert.ok(errors.some((error) => error.includes("path does not exist")));
    assert.ok(errors.some((error) => error.includes("remote does not match") && error.includes("gamma-app")));
    assert.ok(errors.some((error) => error.includes("remote must not contain credentials")));
  });

  test("requires Git to ignore local/paths.toml", () => {
    writeFileSync(join(root, ".gitignore"), "", "utf8");
    write("local/paths.toml", 'alpha-app = "/missing"\n');
    const { errors } = validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) });
    assert.ok(errors.some((error) => error.includes("the local paths are not ignored")));
  });

  test("rejects key in a catalog file as an unknown field", () => {
    write("repositories/alpha-app.toml", 'description = "Alpha application."\nkey = "ABC"\nsystem = "alpha"\n');
    assert.deepEqual(validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) }).errors, [
      "repository alpha-app: unknown field(s): key",
    ]);
  });

  test("shows and finds repositories without a key in JSON or text", () => {
    const shown = capture(() => main(["show", "alpha-app", "--json"], root));
    assert.equal(shown.result, 0);
    assert.equal("key" in JSON.parse(shown.output.join("\n")), false);
    assert.doesNotMatch(capture(() => main(["show", "alpha-app"], root)).output.join("\n"), /(^| )key=/);

    const found = capture(() => main(["find", "alpha-app", "--json"], root));
    assert.equal(found.result, 0);
    const entries = JSON.parse(found.output.join("\n")).entries as Array<Record<string, unknown>>;
    assert.ok(entries.some((entry) => entry.id === "alpha-app"));
    for (const entry of entries) assert.equal("key" in entry, false, String(entry.id));
    assert.doesNotMatch(capture(() => main(["find", "alpha-app"], root)).output.join("\n"), /(^| )key=/);
  });

  test("shows resolved ticket keys in JSON for repositories only", () => {
    write("systems/alpha.toml", 'description = "Alpha system."\nticket-key = "ABC"\n');
    write("repositories/alpha-app.toml", 'description = "Alpha application."\nsystem = "alpha"\nticket-key = "XYZ"\n');
    write("repositories/beta-lib.toml", 'description = "Beta library."\nsystem = "beta"\n');
    write("repositories/independent.toml", 'description = "Independent repository."\n');

    const own = capture(() => main(["show", "alpha-app", "--json"], root));
    const ownData = JSON.parse(own.output.join("\n"));
    assert.equal(ownData["ticket-key"], "XYZ");
    assert.equal(ownData.resolved_ticket_key, "XYZ");
    assert.equal(ownData.ticket_key_source, "repository");

    write("repositories/alpha-app.toml", 'description = "Alpha application."\nsystem = "alpha"\n');
    const inherited = capture(() => main(["show", "alpha-app", "--json"], root));
    const inheritedData = JSON.parse(inherited.output.join("\n"));
    assert.equal(inheritedData.resolved_ticket_key, "ABC");
    assert.equal(inheritedData.ticket_key_source, "system");

    for (const id of ["beta-lib", "independent"]) {
      const result = capture(() => main(["show", id, "--json"], root));
      const data = JSON.parse(result.output.join("\n"));
      assert.equal(data.resolved_ticket_key, null, id);
      assert.equal(data.ticket_key_source, null, id);
    }
    for (const id of ["alpha", "stripe"]) {
      const result = capture(() => main(["show", id, "--json"], root));
      const data = JSON.parse(result.output.join("\n"));
      assert.equal("resolved_ticket_key" in data, false, id);
      assert.equal("ticket_key_source" in data, false, id);
    }
  });

  test("accepts repositories without keys and rejects key on any entry type", () => {
    write("repositories/first-repo.toml", 'description = "First repository."\n');
    write("repositories/second-repo.toml", 'description = "Second repository."\n');
    assert.deepEqual(validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) }).errors, []);

    write("repositories/keyed-repo.toml", 'description = "Keyed repository."\nkey = "ABC"\n');
    write("systems/system-key.toml", 'description = "System key."\nkey = "SYS"\n');
    const { errors } = validateCatalog({ store: new TomlStore(root, chartsRoot), git: new GitCli(root) });
    assert.deepEqual([...errors].sort(), [
      "repository keyed-repo: unknown field(s): key",
      "system system-key: unknown field(s): key",
    ]);
  });

  test("prints check results as JSON and exits with 3 on errors", () => {
    const valid = capture(() => main(["check", "--json"], root));
    const validPayload = JSON.parse(valid.output.join("\n"));
    assert.equal(valid.result, 0);
    assert.equal(validPayload.ok, true);
    assert.ok(Array.isArray(validPayload.warnings));

    write("repositories/invalid-status.toml", 'description = "Invalid status."\nstatus = "paused"\n');
    const invalid = capture(() => main(["check", "--json"], root));
    const invalidPayload = JSON.parse(invalid.output.join("\n"));
    assert.equal(invalid.result, 3);
    assert.equal(invalidPayload.ok, false);
    assert.ok(invalidPayload.errors.length > 0);
  });

  test("rejects tags that tags.toml does not define, even inherited names", () => {
    write(
      "repositories/inherited-tags.toml",
      'description = "Inherited tags."\ntags = ["toString", "constructor", "__proto__", "utility"]\n',
    );
    const { result, output } = capture(() => main(["check"], root));
    assert.notEqual(result, 0);
    assert.deepEqual(
      output.filter((line) => line.includes("repository inherited-tags")),
      [
        'ERROR: repository inherited-tags: tag "toString" is not defined in the tag list',
        'ERROR: repository inherited-tags: tag "constructor" is not defined in the tag list',
        'ERROR: repository inherited-tags: tag "__proto__" is not defined in the tag list',
      ],
    );
  });

  test("accepts inherited names that tags.toml defines", () => {
    write(
      "tags.toml",
      'utility = "Shared tools."\nlibrary = "Reusable code."\n__proto__ = "Proto tag."\nconstructor = "Builds things."\n',
    );
    write(
      "repositories/inherited-tags.toml",
      'description = "Inherited tags."\ntags = ["__proto__", "constructor", "utility"]\n',
    );
    const { result, output } = capture(() => main(["check"], root));
    assert.deepEqual(
      output.filter((line) => line.startsWith("ERROR:")),
      [],
    );
    assert.equal(result, 0);
  });
});

describe("charts add", () => {
  function add(kind: string, id: string, data: unknown, extra: string[] = []) {
    const dataText = typeof data === "string" ? data : JSON.stringify(data);
    return capture(() => main(["add", kind, id, "--data", dataText, ...extra], root));
  }

  test("creates each entry type from its template with only supplied values", () => {
    const systemData = {
      name: 'Quoted "System"',
      description: "Line one.\nLine two.",
      owner: "Team Example",
      "ticket-key": "ABC",
    };
    const system = add("system", "new-system", systemData, ["--json"]);
    const systemPayload = JSON.parse(system.output.join("\\n"));
    assert.equal(system.result, 0, JSON.stringify({ output: system.output, errors: system.errors }));
    assert.equal(systemPayload.type, "system");
    assert.equal(systemPayload.id, "new-system");
    assert.equal("path" in systemPayload, false);
    assert.equal(systemPayload.validation.ok, true);
    const systemContent = readFileSync(join(root, "systems/new-system.toml"), "utf8");
    assert.deepEqual(JSON.parse(JSON.stringify(parseToml(systemContent))), systemData);
    assert.ok(!systemContent.includes("Display name"));
    assert.ok(systemContent.indexOf('owner = "Team Example"') < systemContent.indexOf('ticket-key = "ABC"'));
    assert.ok(readFileSync(join(chartsRoot, "templates/system.toml"), "utf8").includes('# ticket-key = "ABC"'));

    const repoData = {
      description: 'Uses a "quoted" name.\nSecond line.',
      "ticket-key": "ABC",
      system: "alpha",
      tags: ["utility", "library"],
      "depends-on": [
        { id: "beta-lib", via: "npm package" },
        { id: "stripe", via: "API" },
      ],
    };
    const repository = add("repository", "new-repository", repoData, ["--json"]);
    assert.equal(repository.result, 0);
    const repositoryFile = join(root, "repositories/new-repository.toml");
    const repositoryContent = readFileSync(repositoryFile, "utf8");
    const repositoryParsed = JSON.parse(JSON.stringify(parseToml(repositoryContent))) as Record<string, unknown>;
    assert.deepEqual(repositoryParsed, repoData);
    assert.ok(repositoryContent.indexOf('ticket-key = "ABC"') < repositoryContent.indexOf('system = "alpha"'));
    assert.doesNotMatch(readFileSync(join(chartsRoot, "templates/repository.toml"), "utf8"), /^#? ?key =/m);
    assert.ok(readFileSync(join(chartsRoot, "templates/repository.toml"), "utf8").includes('# ticket-key = "ABC"'));
    assert.ok(!("id" in repositoryParsed));
    assert.ok(!repositoryContent.includes("Short purpose of this repository"));

    const externalData = { description: "External payment service.", provider: "example", kind: "saas" };
    const external = add("external", "new-external", externalData, ["--json"]);
    assert.equal(external.result, 0);
    assert.deepEqual(
      JSON.parse(JSON.stringify(parseToml(readFileSync(join(root, "externals/new-external.toml"), "utf8")))),
      externalData,
    );
    assert.ok(!existsSync(join(root, "systems/new-external.toml")));
  });

  test("ignores existing catalog templates when adding an entry", () => {
    const legacyTemplate = 'description = "Catalog template."\nname = "Old order"\n';
    const legacyNote = "Owner file.\n";
    write("templates/repository.toml", legacyTemplate);
    write("templates/owner-note.txt", legacyNote);

    const result = capture(() =>
      main(
        [
          "add",
          "repository",
          "template-source-check",
          "--catalog",
          "nautilus",
          "--data",
          JSON.stringify({
            name: "Charts template",
            description: "Written from Charts.",
            system: "alpha",
          }),
          "--json",
        ],
        root,
      ),
    );
    assert.equal(result.result, 0, result.output.join("\\n"));

    const entry = readFileSync(join(root, "repositories/template-source-check.toml"), "utf8");
    assert.ok(entry.indexOf('name = "Charts template"') < entry.indexOf('description = "Written from Charts."'));
    assert.equal(readFileSync(join(root, "templates/repository.toml"), "utf8"), legacyTemplate);
    assert.equal(readFileSync(join(root, "templates/owner-note.txt"), "utf8"), legacyNote);
    const committedFiles = execFileSync("git", ["-C", root, "show", "--pretty=format:", "--name-only", "HEAD"], {
      encoding: "utf8",
    })
      .trim()
      .split("\n");
    assert.equal(
      committedFiles.some((file) => file.startsWith("templates/")),
      false,
    );
  });

  test("checks catalogs with and without unused templates", () => {
    const without = capture(() => main(["check", "--catalog", "nautilus", "--json"], root));
    assert.equal(without.result, 0, without.output.join("\\n"));
    assert.doesNotMatch([...without.output, ...without.errors].join("\\n"), /templates/i);

    const legacyTemplate = "not = [ valid TOML\n";
    writeAt(root, "templates/repository.toml", legacyTemplate);
    const withTemplates = capture(() => main(["check", "--catalog", "nautilus", "--json"], root));
    assert.equal(withTemplates.result, 0, withTemplates.output.join("\\n"));
    assert.doesNotMatch([...withTemplates.output, ...withTemplates.errors].join("\\n"), /templates/i);
    assert.equal(readFileSync(join(root, "templates/repository.toml"), "utf8"), legacyTemplate);
  });

  test("reports a missing Charts template when updating an entry", () => {
    rmSync(join(chartsRoot, "templates/repository.toml"));
    const result = new TomlStore(root, chartsRoot).updateEntry("repository", "alpha-app", { owner: "Team Alpha" }, [
      "owner",
    ]);
    assert.equal(result.status, "invalid");
    if (result.status === "invalid") {
      assert.match(result.errors.join(" "), /cannot read template for repository/);
    }
  });

  test("omits optional template values when they are not supplied", () => {
    const result = add("system", "minimal-system", { description: "A minimal system." }, ["--json"]);
    assert.equal(result.result, 0);
    assert.deepEqual(
      JSON.parse(JSON.stringify(parseToml(readFileSync(join(root, "systems/minimal-system.toml"), "utf8")))),
      { description: "A minimal system." },
    );
  });

  test("rejects malformed or invalid input without writing files", () => {
    const cases: Array<{ kind: string; id: string; data: unknown; expected: string; code: string }> = [
      {
        kind: "invalid",
        id: "new-entry",
        data: { description: "Example." },
        expected: "invalid entry type",
        code: "usage",
      },
      { kind: "system", id: "Bad_ID", data: { description: "Example." }, expected: "invalid ID", code: "usage" },
      {
        kind: "system",
        id: "missing-description",
        data: { name: "No description" },
        expected: "missing required field: description",
        code: "invalid-entry",
      },
      {
        kind: "system",
        id: "unknown-field",
        data: { description: "Example.", extra: true },
        expected: "unknown field(s): extra",
        code: "invalid-entry",
      },
      {
        kind: "system",
        id: "bad-status",
        data: { description: "Example.", status: "paused" },
        expected: "invalid status",
        code: "invalid-entry",
      },
      {
        kind: "system",
        id: "bad-name",
        data: { description: "Example.", name: false },
        expected: "name must be a string",
        code: "invalid-entry",
      },
      {
        kind: "system",
        id: "id-in-data",
        data: { id: "wrong", description: "Example." },
        expected: "do not include id",
        code: "usage",
      },
    ];
    for (const item of cases) {
      const result = add(item.kind, item.id, item.data, ["--json"]);
      assert.equal(result.result, item.code === "usage" ? 1 : 3, JSON.stringify(item));
      assert.equal(JSON.parse(result.output.join("\n")).error.code, item.code, JSON.stringify(item));
      assert.ok(result.output.join("\\n").includes(item.expected), result.output.join("\\n"));
      for (const directory of ["systems", "repositories", "externals"]) {
        assert.equal(existsSync(join(root, directory, `${item.id}.toml`)), false);
      }
    }

    const malformed = capture(() => main(["add", "system", "bad-json", "--data", "{", "--json"], root));
    assert.equal(malformed.result, 1);
    assert.ok(JSON.parse(malformed.output.join("\\n")).error.message.includes("not valid JSON"));
    assert.equal(existsSync(join(root, "systems/bad-json.toml")), false);

    for (const value of ["[]", "null", '"text"']) {
      const result = capture(() => main(["add", "system", "not-object", "--data", value, "--json"], root));
      assert.equal(result.result, 1);
      assert.ok(JSON.parse(result.output.join("\\n")).error.message.includes("JSON object"));
      assert.equal(existsSync(join(root, "systems/not-object.toml")), false);
    }

    const invalidLocalPath = capture(() =>
      main(
        [
          "add",
          "external",
          "external-path",
          "--data",
          '{"description":"Example."}',
          "--local-path",
          "/tmp/work",
          "--json",
        ],
        root,
      ),
    );
    assert.equal(invalidLocalPath.result, 1);
    assert.ok(JSON.parse(invalidLocalPath.output.join("\\n")).error.message.includes("only for repository"));
    assert.equal(existsSync(join(root, "externals/external-path.toml")), false);
  });

  test("rejects IDs used by any entry type without overwriting files", () => {
    const originalSystem = readFileSync(join(root, "systems/alpha.toml"), "utf8");
    const originalRepository = readFileSync(join(root, "repositories/alpha-app.toml"), "utf8");
    const originalExternal = readFileSync(join(root, "externals/stripe.toml"), "utf8");
    for (const [kind, id] of [
      ["repository", "alpha"],
      ["external", "alpha-app"],
      ["system", "stripe"],
    ]) {
      const result = add(kind, id, { description: "Must not replace." }, ["--json"]);
      assert.equal(result.result, 3);
      assert.ok(JSON.stringify(JSON.parse(result.output.join("\\n"))).includes("already exists"));
    }
    assert.equal(readFileSync(join(root, "systems/alpha.toml"), "utf8"), originalSystem);
    assert.equal(readFileSync(join(root, "repositories/alpha-app.toml"), "utf8"), originalRepository);
    assert.equal(readFileSync(join(root, "externals/stripe.toml"), "utf8"), originalExternal);
  });

  test("rejects invalid ticket-key values without writing", () => {
    const values: unknown[] = ["A", "abc", "1AB", "AB-C", "ABCDEFGHIJK", 12];
    const form = "ticket-key must be 2–10 characters: an uppercase letter, then uppercase letters or digits";
    let number = 0;
    for (const kind of ["system", "repository"]) {
      for (const value of values) {
        const id = `bad-ticket-key-${number}`;
        number += 1;
        const result = add(kind, id, { description: "Invalid ticket key.", "ticket-key": value }, ["--json"]);
        assert.equal(result.result, 3, `${kind} ${JSON.stringify(value)}`);
        const payload = JSON.parse(result.output.join("\n"));
        const directory = kind === "system" ? "systems" : "repositories";
        assert.equal(payload.error.code, "invalid-entry");
        assert.deepEqual(payload.error.details.errors, [`${kind} ${id}: ${form}`]);
        assert.equal(existsSync(join(root, `${directory}/${id}.toml`)), false);
      }
    }
  });

  test("checks unknown fields, tags, dependencies, and remotes before writing", () => {
    const cases = [
      { id: "with-key", data: { description: "Example.", key: "ABC" }, error: "unknown field(s): key" },
      { id: "bad-tag", data: { description: "Example.", tags: ["unknown"] }, error: "tag" },
      {
        id: "bad-dependency",
        data: { description: "Example.", "depends-on": [{ id: "missing" }] },
        error: "does not exist",
      },
      {
        id: "system-dependency",
        data: { description: "Example.", "depends-on": [{ id: "alpha" }] },
        error: "not a repository or external",
      },
      {
        id: "bad-remote",
        data: { description: "Example.", remote: "https://user:token@example.com/repo.git" },
        error: "remote must not contain credentials",
      },
    ];
    for (const item of cases) {
      const result = add("repository", item.id, item.data, ["--json"]);
      assert.equal(result.result, 3, item.id);
      assert.ok(JSON.stringify(JSON.parse(result.output.join("\\n"))).includes(item.error), item.id);
      assert.equal(existsSync(join(root, `repositories/${item.id}.toml`)), false);
    }
  });

  test("adds a checked repository path and keeps catalog files ignored and unstaged", () => {
    const localRepository = join(temporary, "local-repository");
    mkdirSync(localRepository);
    execFileSync("git", ["init", "-q", localRepository]);
    const remote = "https://example.com/team/new-repository.git";
    execFileSync("git", ["-C", localRepository, "remote", "add", "origin", remote]);
    const result = add("repository", "path-repository", { description: "A local repository.", remote }, [
      "--local-path",
      localRepository,
      "--json",
    ]);
    assert.equal(result.result, 0);
    assert.deepEqual(JSON.parse(JSON.stringify(parseToml(readFileSync(join(root, "local/paths.toml"), "utf8")))), {
      "path-repository": localRepository,
    });
    assert.equal(spawnSync("git", ["-C", root, "check-ignore", "repositories/path-repository.toml"]).status, 1);
    assert.equal(
      execFileSync("git", ["-C", root, "log", "-1", "--pretty=format:", "--name-only"], { encoding: "utf8" }).trim(),
      "repositories/path-repository.toml",
    );
    assert.equal(
      execFileSync("git", ["-C", root, "check-ignore", "local/paths.toml"], { encoding: "utf8" }).trim(),
      "local/paths.toml",
    );
    execFileSync("git", ["-C", root, "diff", "--cached", "--quiet"]);
  });

  test("appends a local path without changing existing comments or formatting", () => {
    const existingRepository = join(temporary, "existing-path-repository");
    mkdirSync(existingRepository);
    execFileSync("git", ["init", "-q", existingRepository]);
    const newRepository = join(temporary, "new-path-repository");
    mkdirSync(newRepository);
    execFileSync("git", ["init", "-q", newRepository]);
    const original = `# Existing paths\n\n"alpha-app" = ${JSON.stringify(existingRepository)}\n`;
    write("local/paths.toml", original);

    const result = add("repository", "path-preservation", { description: "Preserves local path text." }, [
      "--local-path",
      newRepository,
    ]);
    assert.equal(result.result, 0, JSON.stringify({ output: result.output, errors: result.errors }));
    assert.equal(
      readFileSync(join(root, "local/paths.toml"), "utf8"),
      `${original}path-preservation = ${JSON.stringify(newRepository)}\n`,
    );
  });

  test("adds a newline before appending and keeps the paths file parseable", () => {
    const existingRepository = join(temporary, "existing-path-repository");
    mkdirSync(existingRepository);
    execFileSync("git", ["init", "-q", existingRepository]);
    const newRepository = join(temporary, "new-path-repository");
    mkdirSync(newRepository);
    execFileSync("git", ["init", "-q", newRepository]);
    const original = `# Existing path\n"alpha-app" = ${JSON.stringify(existingRepository)}`;
    write("local/paths.toml", original);

    const result = add("repository", "newline-path", { description: "Adds a local path." }, [
      "--local-path",
      newRepository,
    ]);
    const pathsText = readFileSync(join(root, "local/paths.toml"), "utf8");
    assert.equal(result.result, 0, JSON.stringify({ output: result.output, errors: result.errors }));
    assert.equal(pathsText, `${original}\nnewline-path = ${JSON.stringify(newRepository)}\n`);
    assert.deepEqual(JSON.parse(JSON.stringify(parseToml(pathsText))), {
      "alpha-app": existingRepository,
      "newline-path": newRepository,
    });
  });

  test("replaces a stale local path and reports a warning in JSON", () => {
    const localRepository = join(temporary, "replacement-repository");
    mkdirSync(localRepository);
    execFileSync("git", ["init", "-q", localRepository]);
    const original = 'stale-json = "/old"  # note\n';
    write("local/paths.toml", original);

    const result = add("repository", "stale-json", { description: "Replaces a stale local path." }, [
      "--local-path",
      localRepository,
      "--json",
    ]);
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 0);
    assert.equal(
      readFileSync(join(root, "local/paths.toml"), "utf8"),
      `stale-json = ${JSON.stringify(localRepository)}  # note\n`,
    );
    assert.deepEqual(payload.validation.warnings, [
      'replaced the existing local path for "stale-json" in the local paths',
    ]);
    assert.equal(capture(() => main(["check"], root)).result, 0);
  });

  test("keeps BOM, quoted key, comment, and CRLF when replacing a path", () => {
    const oldRepository = join(temporary, "old-bom-repository");
    const newRepository = join(temporary, "new-bom-repository");
    for (const repository of [oldRepository, newRepository]) {
      mkdirSync(repository);
      execFileSync("git", ["init", "-q", repository]);
    }
    const original = `\uFEFF"bom-path" = ${JSON.stringify(oldRepository)} # note\r\n`;
    write("local/paths.toml", original);

    const result = add("repository", "bom-path", { description: "Keeps path file formatting." }, [
      "--local-path",
      newRepository,
      "--json",
    ]);
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 0);
    assert.equal(
      readFileSync(join(root, "local/paths.toml"), "utf8"),
      `\uFEFF"bom-path" = ${JSON.stringify(newRepository)} # note\r\n`,
    );
    assert.deepEqual(payload.validation.warnings, [
      'replaced the existing local path for "bom-path" in the local paths',
    ]);
  });

  test("keeps CRLF when it appends a local path", () => {
    const existingRepository = join(temporary, "existing-crlf-repository");
    const newRepository = join(temporary, "new-crlf-repository");
    for (const repository of [existingRepository, newRepository]) {
      mkdirSync(repository);
      execFileSync("git", ["init", "-q", repository]);
    }
    const original = `# Existing paths\r\n"alpha-app" = ${JSON.stringify(existingRepository)}\r\n`;
    write("local/paths.toml", original);

    const result = add("repository", "crlf-path", { description: "Keeps CRLF line endings." }, [
      "--local-path",
      newRepository,
    ]);
    assert.equal(result.result, 0, JSON.stringify({ output: result.output, errors: result.errors }));
    assert.equal(
      readFileSync(join(root, "local/paths.toml"), "utf8"),
      `${original}crlf-path = ${JSON.stringify(newRepository)}\r\n`,
    );
  });

  test("reports a stale local path warning in text", () => {
    const localRepository = join(temporary, "replacement-repository");
    mkdirSync(localRepository);
    execFileSync("git", ["init", "-q", localRepository]);
    write("local/paths.toml", 'stale-text = "/old"  # note\n');

    const result = add("repository", "stale-text", { description: "Replaces a stale local path." }, [
      "--local-path",
      localRepository,
    ]);
    assert.equal(result.result, 0);
    assert.ok(result.output.includes('WARNING: replaced the existing local path for "stale-text" in the local paths'));
    assert.equal(capture(() => main(["check"], root)).result, 0);
  });

  test("rejects dotted, table, multi-line, and duplicate stale mappings without writing", () => {
    const localRepository = join(temporary, "invalid-mapping-repository");
    mkdirSync(localRepository);
    execFileSync("git", ["init", "-q", localRepository]);
    const cases = [
      { id: "dotted-path", text: '"dotted-path".x = "/old"\n' },
      { id: "table-path", text: '[table-path]\npath = "/old"\n' },
      { id: "multiline-path", text: 'multiline-path = """old\npath"""\n' },
      { id: "duplicate-path", text: 'duplicate-path = "/old"\nduplicate-path = "/other"\n' },
    ];
    for (const { id, text } of cases) {
      write("local/paths.toml", text);
      const result = add("repository", id, { description: "Rejects an unsafe local path mapping." }, [
        "--local-path",
        localRepository,
        "--json",
      ]);
      const payload = JSON.parse(result.output.join("\\n"));
      assert.equal(result.result, 3, id);
      assert.deepEqual(payload.error.details.errors, [
        `the local paths: cannot replace the existing local path for ${JSON.stringify(id)}; edit the file by hand`,
      ]);
      assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), text);
      assert.equal(existsSync(join(root, `repositories/${id}.toml`)), false);
    }
  });

  test("does not replace a path-like key inside a table section", () => {
    const original = '[other]\nsection-path = "/old"\n';
    write("local/paths.toml", original);

    const result = new TomlStore(root, chartsRoot).createEntry(
      "repository",
      "section-path",
      { description: "Does not replace a nested path." },
      "/work/new",
    );
    assert.equal(result.status, "invalid");
    assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), original);
    assert.equal(existsSync(join(root, "repositories/section-path.toml")), false);
  });

  test("does not rewrite target-like text inside a multi-line string", () => {
    const original = 'b = """\nhidden-path = "/old"\n"""\n';
    write("local/paths.toml", original);

    const result = new TomlStore(root, chartsRoot).createEntry(
      "repository",
      "hidden-path",
      { description: "Ignores text inside a string." },
      "/work/new",
    );
    assert.equal(result.status, "created");
    if (result.status !== "created") return;
    assert.deepEqual(result.warnings, []);
    assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), `${original}hidden-path = "/work/new"\n`);
  });

  test("does not append a path inside a table section", () => {
    const original = 'b = "/x"\n[meta]\nv = 1';
    write("local/paths.toml", original);

    const result = new TomlStore(root, chartsRoot).createEntry(
      "repository",
      "new-after-section",
      { description: "Does not append inside a table." },
      "/work/new",
    );
    assert.equal(result.status, "invalid");
    assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), original);
    assert.equal(existsSync(join(root, "repositories/new-after-section.toml")), false);
  });

  test("keeps the existing mapping and skips the warning when the path is unchanged", () => {
    const localRepository = join(temporary, "same-path-repository");
    mkdirSync(localRepository);
    execFileSync("git", ["init", "-q", localRepository]);
    const original = `"same-path" = ${JSON.stringify(localRepository)} # note\n`;
    write("local/paths.toml", original);

    const result = add("repository", "same-path", { description: "Keeps the existing local path." }, [
      "--local-path",
      localRepository,
      "--json",
    ]);
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 0);
    assert.deepEqual(payload.validation.warnings, []);
    assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), original);
  });

  test("restores appended path text exactly after remote mismatch", () => {
    const existingRepository = join(temporary, "existing-path-repository");
    mkdirSync(existingRepository);
    execFileSync("git", ["init", "-q", existingRepository]);
    const mismatchedRepository = join(temporary, "mismatched-repository");
    mkdirSync(mismatchedRepository);
    execFileSync("git", ["init", "-q", mismatchedRepository]);
    execFileSync("git", ["-C", mismatchedRepository, "remote", "add", "origin", "https://example.com/other.git"]);
    const original = `# Existing paths\n\n"alpha-app" = ${JSON.stringify(existingRepository)}\n`;
    write("local/paths.toml", original);

    const result = add(
      "repository",
      "rollback-append",
      { description: "Rolls back an appended path.", remote: "https://example.com/wanted.git" },
      ["--local-path", mismatchedRepository, "--json"],
    );
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 3);
    assert.ok(payload.error.details.errors.some((error: string) => error.includes("remote does not match")));
    assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), original);
    assert.equal(existsSync(join(root, "repositories/rollback-append.toml")), false);
  });

  test("restores replaced path text exactly after remote mismatch", () => {
    const mismatchedRepository = join(temporary, "mismatched-repository");
    mkdirSync(mismatchedRepository);
    execFileSync("git", ["init", "-q", mismatchedRepository]);
    execFileSync("git", ["-C", mismatchedRepository, "remote", "add", "origin", "https://example.com/other.git"]);
    const original = 'rollback-replace = "/old"  # note\n';
    write("local/paths.toml", original);

    const result = add(
      "repository",
      "rollback-replace",
      { description: "Rolls back a replaced path.", remote: "https://example.com/wanted.git" },
      ["--local-path", mismatchedRepository, "--json"],
    );
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 3);
    assert.ok(payload.error.details.errors.some((error: string) => error.includes("remote does not match")));
    assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), original);
    assert.equal(existsSync(join(root, "repositories/rollback-replace.toml")), false);
  });

  test("rolls back a failed path check and restores an existing map exactly", () => {
    const localRepository = join(temporary, "existing-repository");
    mkdirSync(localRepository);
    execFileSync("git", ["init", "-q", localRepository]);
    const original = `alpha-app = ${JSON.stringify(localRepository)}\n`;
    write("local/paths.toml", original);
    const result = add("repository", "rollback-repository", { description: "Has an invalid local path." }, [
      "--local-path",
      join(temporary, "missing-repository"),
      "--json",
    ]);
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 3);
    assert.equal(payload.error.code, "invalid-entry");
    assert.equal(payload.error.message, "could not add repository rollback-repository: validation failed");
    assert.ok(payload.error.details.errors.some((error: string) => error.includes("path does not exist")));
    assert.equal(existsSync(join(root, "repositories/rollback-repository.toml")), false);
    assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), original);
  });

  test("removes a new path map after validation fails", () => {
    assert.equal(existsSync(join(root, "local/paths.toml")), false);
    const result = add("repository", "rollback-without-map", { description: "Has an invalid local path." }, [
      "--local-path",
      join(temporary, "missing-repository"),
      "--json",
    ]);
    assert.equal(result.result, 3);
    assert.equal(existsSync(join(root, "repositories/rollback-without-map.toml")), false);
    assert.equal(existsSync(join(root, "local/paths.toml")), false);
  });

  test("rolls back a local path whose Git remote does not match", () => {
    const localRepository = join(temporary, "mismatched-repository");
    mkdirSync(localRepository);
    execFileSync("git", ["init", "-q", localRepository]);
    execFileSync("git", ["-C", localRepository, "remote", "add", "origin", "https://example.com/other.git"]);
    const result = add(
      "repository",
      "remote-mismatch",
      { description: "Has a remote mismatch.", remote: "https://example.com/wanted.git" },
      ["--local-path", localRepository, "--json"],
    );
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 3);
    assert.ok(payload.error.details.errors.some((error: string) => error.includes("remote does not match")));
    assert.equal(existsSync(join(root, "repositories/remote-mismatch.toml")), false);
    assert.equal(existsSync(join(root, "local/paths.toml")), false);
  });

  test("adds repository tags and appends them without changing prior tag text", () => {
    const originalTags = readFileSync(join(root, "tags.toml"), "utf8");
    const result = add("repository", "demo", { description: "Demo.", tags: ["data-pipeline"] }, [
      "--new-tag",
      "data-pipeline=Moves data between systems.",
    ]);
    assert.equal(result.result, 0, JSON.stringify({ output: result.output, errors: result.errors }));
    assert.equal(
      readFileSync(join(root, "tags.toml"), "utf8"),
      `${originalTags}data-pipeline = "Moves data between systems."\n`,
    );
    assert.equal(existsSync(join(root, "repositories/demo.toml")), true);
    assert.equal(capture(() => main(["check"], root)).result, 0);
    assert.ok(result.output.some((line) => line.includes("New tags: data-pipeline.")));
  });

  test("adds a separator when tags.toml has no final newline", () => {
    const originalTags = 'utility = "Shared tools."\nlibrary = "Reusable code."';
    write("tags.toml", originalTags);
    const result = add("repository", "newline-tag", { description: "Newline tag.", tags: ["data-pipeline"] }, [
      "--new-tag",
      "data-pipeline=Moves data.",
    ]);
    assert.equal(result.result, 0, JSON.stringify({ output: result.output, errors: result.errors }));
    assert.equal(readFileSync(join(root, "tags.toml"), "utf8"), `${originalTags}\ndata-pipeline = "Moves data."\n`);
  });

  test("rejects an undefined tag without --new-tag and writes nothing", () => {
    const originalTags = readFileSync(join(root, "tags.toml"), "utf8");
    const result = add("repository", "missing-tag", { description: "Missing tag.", tags: ["data-pipeline"] }, [
      "--json",
    ]);
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 3);
    assert.ok(
      payload.error.details.errors.includes(
        'repository missing-tag: tag "data-pipeline" is not defined in the tag list',
      ),
    );
    assert.equal(existsSync(join(root, "repositories/missing-tag.toml")), false);
    assert.equal(readFileSync(join(root, "tags.toml"), "utf8"), originalTags);
    assert.equal(existsSync(join(root, "local/paths.toml")), false);
  });

  test("rejects invalid and already-defined new tags without writing", () => {
    write("tags.toml", 'utility = "Shared tools."\nlibrary = "Reusable code."\nconstructor = "Builds things."\n');
    const originalTags = readFileSync(join(root, "tags.toml"), "utf8");
    const cases = [
      { id: "bad-tag-case", name: "Data_Pipeline", tags: ["Data_Pipeline"] },
      { id: "inherited-tag", name: "toString", tags: ["toString"] },
      { id: "existing-utility", name: "utility", tags: ["utility"] },
      { id: "existing-constructor", name: "constructor", tags: ["constructor"] },
      { id: "unused-tag", name: "unused-tag", tags: [] },
    ];
    for (const item of cases) {
      const result = add("repository", item.id, { description: "Invalid new tag.", tags: item.tags }, [
        "--new-tag",
        `${item.name}=New description.`,
        "--json",
      ]);
      assert.equal(result.result, 3, item.name);
      assert.equal(existsSync(join(root, `repositories/${item.id}.toml`)), false);
      assert.equal(readFileSync(join(root, "tags.toml"), "utf8"), originalTags);
    }
  });

  test("rejects invalid --new-tag usage without writing files", () => {
    const originalTags = readFileSync(join(root, "tags.toml"), "utf8");
    const cases = [
      { kind: "system", id: "tag-system", extra: ["--new-tag", "new-tag=Description."] },
      { kind: "external", id: "tag-external", extra: ["--new-tag", "new-tag=Description."] },
      { kind: "repository", id: "missing-equals", extra: ["--new-tag", "new-tag"] },
      { kind: "repository", id: "empty-name", extra: ["--new-tag", "=Description."] },
      { kind: "repository", id: "empty-description", extra: ["--new-tag", "new-tag="] },
      {
        kind: "repository",
        id: "duplicate-tag",
        extra: ["--new-tag", "new-tag=First.", "--new-tag", "new-tag=Second."],
      },
    ];
    for (const item of cases) {
      const result = add(item.kind, item.id, { description: "Usage error." }, item.extra);
      assert.equal(result.result, 1, item.id);
      assert.equal(
        existsSync(
          join(
            root,
            `${item.kind === "system" ? "systems" : item.kind === "external" ? "externals" : "repositories"}/${item.id}.toml`,
          ),
        ),
        false,
      );
      assert.equal(readFileSync(join(root, "tags.toml"), "utf8"), originalTags);
      assert.equal(existsSync(join(root, "local/paths.toml")), false);
    }
  });

  test("restores tags and local paths after a remote mismatch", () => {
    const existingRepository = join(temporary, "existing-repository");
    mkdirSync(existingRepository);
    execFileSync("git", ["init", "-q", existingRepository]);
    const originalPaths = `# Existing path\nalpha-app = ${JSON.stringify(existingRepository)}\n`;
    write("local/paths.toml", originalPaths);
    const originalTags = readFileSync(join(root, "tags.toml"), "utf8");

    const mismatchedRepository = join(temporary, "mismatched-repository");
    mkdirSync(mismatchedRepository);
    execFileSync("git", ["init", "-q", mismatchedRepository]);
    execFileSync("git", ["-C", mismatchedRepository, "remote", "add", "origin", "https://example.com/other.git"]);
    const result = add(
      "repository",
      "rollback-new-tag",
      { description: "Rollback.", remote: "https://example.com/wanted.git", tags: ["data-pipeline"] },
      ["--local-path", mismatchedRepository, "--new-tag", "data-pipeline=Moves data."],
    );
    assert.equal(result.result, 3);
    assert.ok(result.errors.join("\\n").includes("remote does not match"));
    assert.equal(existsSync(join(root, "repositories/rollback-new-tag.toml")), false);
    assert.equal(readFileSync(join(root, "tags.toml"), "utf8"), originalTags);
    assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), originalPaths);
  });

  test("escapes a new tag description and returns exact text from show", () => {
    const description = 'Moves "quoted" data with \\ paths, café, and key=value.';
    const result = add("repository", "escaped-tag", { description, tags: ["escaped-tag"] }, [
      "--new-tag",
      `escaped-tag=${description}`,
    ]);
    assert.equal(result.result, 0, JSON.stringify({ output: result.output, errors: result.errors }));
    assert.equal(capture(() => main(["check"], root)).result, 0);
    const tags = parseToml(readFileSync(join(root, "tags.toml"), "utf8")) as Record<string, unknown>;
    assert.equal(tags["escaped-tag"], description);
    const shown = capture(() => main(["show", "escaped-tag", "--json"], root));
    assert.equal(shown.result, 0);
    assert.equal(JSON.parse(shown.output.join("\\n")).description, description);
  });

  test("returns new tag names in JSON order without adding a path field", () => {
    const result = add("repository", "json-tags", { description: "JSON tags.", tags: ["first-tag", "second-tag"] }, [
      "--new-tag",
      "first-tag=First.",
      "--new-tag",
      "second-tag=Second.",
      "--json",
    ]);
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 0);
    assert.deepEqual(payload.new_tags, ["first-tag", "second-tag"]);
    assert.equal("path" in payload, false);
    assert.deepEqual(Object.keys(payload), ["ok", "type", "id", "validation", "new_tags"]);
  });

  test("reports text success and JSON argument errors", () => {
    const text = add("external", "text-entry", { description: "Text output." });
    assert.equal(text.result, 0);
    const output = text.output.join("\\n");
    assert.ok(output.includes("Created external text-entry; validation ok"));
    assert.doesNotMatch(output, /\.toml|(?:repositories|systems|externals|local)\//);

    const jsonError = capture(() => main(["add", "repository", "bad-json-output", "--data", "{", "--json"], root));
    const payload = JSON.parse(jsonError.output.join("\\n"));
    assert.equal(jsonError.result, 1);
    assert.equal(payload.error.code, "usage");
    assert.ok(payload.error.message.includes("not valid JSON"));

    const validationFailure = capture(() =>
      main(
        [
          "add",
          "repository",
          "text-path-failure",
          "--data",
          '{"description":"Failure output."}',
          "--local-path",
          join(temporary, "missing-path"),
        ],
        root,
      ),
    );
    assert.equal(validationFailure.result, 3);
    assert.ok(validationFailure.errors.some((line) => line.includes("path does not exist")));
    assert.ok(validationFailure.errors.some((line) => line.includes("validation failed")));
    assert.equal(existsSync(join(root, "repositories/text-path-failure.toml")), false);
  });
});

describe("charts set", () => {
  function update(id: string, data?: unknown, extra: string[] = []) {
    const args = ["set", id];
    if (data !== undefined) args.push("--data", typeof data === "string" ? data : JSON.stringify(data));
    return capture(() => main([...args, ...extra], root));
  }

  test("returns no store path in text or JSON", () => {
    const jsonResult = update("alpha-app", { description: "Updated from JSON." }, ["--json"]);
    const payload = JSON.parse(jsonResult.output.join("\\n"));
    assert.equal(jsonResult.result, 0);
    assert.equal("path" in payload, false);
    assert.doesNotMatch(JSON.stringify(payload), /\.toml|(?:repositories|systems|externals|local)\//);

    const textResult = update("beta-lib", { description: "Updated from text." });
    const output = textResult.output.join("\\n");
    assert.equal(textResult.result, 0);
    assert.match(output, /Updated repository beta-lib; changed fields: description; validation ok/);
    assert.doesNotMatch(output, /\.toml|(?:repositories|systems|externals|local)\//);
  });

  test("adds a missing field in template order and keeps all other text", () => {
    const original =
      '# header\ndescription = "Alpha application."\n# before system\nsystem = "alpha"\ntags = ["utility"]\n# footer\n';
    write("repositories/alpha-app.toml", original);
    const result = update("alpha-app", { "ticket-key": "NEW" }, ["--json"]);
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 0, JSON.stringify({ output: result.output, errors: result.errors }));
    assert.deepEqual(payload.changed, ["ticket-key"]);
    assert.equal(
      readFileSync(join(root, "repositories/alpha-app.toml"), "utf8"),
      '# header\ndescription = "Alpha application."\nticket-key = "NEW"\n# before system\nsystem = "alpha"\ntags = ["utility"]\n# footer\n',
    );
  });

  test("replaces a multi-line dependency field and keeps outside comments", () => {
    const original = [
      'description = "Alpha application."',
      'system = "alpha"',
      'tags = ["utility"]',
      "# before dependencies",
      "depends-on = [",
      '  { id = "beta-lib", via = "npm" },',
      '  { id = "stripe", via = "API" },',
      "]",
      "# after dependencies",
      "",
    ].join("\n");
    write("repositories/alpha-app.toml", original);
    const result = update("alpha-app", { "depends-on": [{ id: "beta-lib", via: "pnpm" }] }, ["--json"]);
    assert.equal(result.result, 0, JSON.stringify({ output: result.output, errors: result.errors }));
    assert.equal(
      readFileSync(join(root, "repositories/alpha-app.toml"), "utf8"),
      'description = "Alpha application."\nsystem = "alpha"\ntags = ["utility"]\n# before dependencies\ndepends-on = [{ id = "beta-lib", via = "pnpm" }]\n# after dependencies\n',
    );
  });

  test("refuses unsafe field layouts and leaves each file unchanged", () => {
    const cases = [
      { text: 'description = "One"\ndescription = "Two"\n', reason: "field appears more than once" },
      { text: 'description.extra = "One"\n', reason: "field uses a dotted key" },
      { text: 'description = "One"\n[meta]\nvalue = 1\n', reason: "file contains a table section" },
    ];
    for (const [index, item] of cases.entries()) {
      const id = `unsafe-${index}`;
      const path = `repositories/${id}.toml`;
      write(path, item.text);
      const original = readFileSync(join(root, path), "utf8");
      const store = new TomlStore(root, chartsRoot);
      const result = store.updateEntry("repository", id, { description: "Updated." }, ["description"]);
      assert.equal(result.status, "invalid", id);
      if (result.status === "invalid")
        assert.ok(result.errors.join(" ").includes(item.reason), result.errors.join(" "));
      assert.equal(readFileSync(join(root, path), "utf8"), original);
    }
  });

  test("sets or replaces a repository path and appends a used new tag", () => {
    const work = join(temporary, "set-path");
    mkdirSync(work);
    execFileSync("git", ["init", "-q", work]);
    write("local/paths.toml", 'alpha-app = "/old/path" # keep note\n');
    const pathResult = update("alpha-app", undefined, ["--local-path", work, "--json"]);
    const pathPayload = JSON.parse(pathResult.output.join("\\n"));
    assert.equal(pathResult.result, 0, JSON.stringify({ output: pathResult.output, errors: pathResult.errors }));
    assert.ok(
      pathPayload.validation.warnings.some((warning: string) => warning.includes("replaced the existing local path")),
    );
    assert.equal(
      readFileSync(join(root, "local/paths.toml"), "utf8"),
      `alpha-app = ${JSON.stringify(work)} # keep note\n`,
    );

    const tagResult = update("alpha-app", { tags: ["utility", "data-pipeline"] }, [
      "--new-tag",
      "data-pipeline=Moves data.",
      "--json",
    ]);
    const tagPayload = JSON.parse(tagResult.output.join("\\n"));
    assert.equal(tagResult.result, 0, JSON.stringify({ output: tagResult.output, errors: tagResult.errors }));
    assert.deepEqual(tagPayload.new_tags, ["data-pipeline"]);
    assert.equal(
      (parseToml(readFileSync(join(root, "tags.toml"), "utf8")) as Record<string, unknown>)["data-pipeline"],
      "Moves data.",
    );
  });

  test("sets only a named catalog path without creating a catalog commit", () => {
    const work = join(temporary, "set-path-only");
    mkdirSync(work);
    execFileSync("git", ["init", "-q", work]);
    write("local/paths.toml", 'alpha-app = "/old/path"\n');
    execFileSync("git", ["-C", root, "add", ".gitignore", ".gitattributes"]);
    execFileSync("git", [
      "-C",
      root,
      "-c",
      "user.name=Charts Test",
      "-c",
      "user.email=charts@example.com",
      "commit",
      "--quiet",
      "-m",
      "Track catalog ignore rules",
    ]);
    assert.equal(execFileSync("git", ["-C", root, "status", "--porcelain"], { encoding: "utf8" }).trim(), "");
    const headBefore = execFileSync("git", ["-C", root, "log", "-1", "--format=%H"], { encoding: "utf8" }).trim();

    const result = update("alpha-app", undefined, ["--local-path", work, "--json"]);
    const payload = JSON.parse(result.output.join("\\n"));
    assert.equal(result.result, 0, JSON.stringify({ output: result.output, errors: result.errors }));
    assert.equal(payload.ok, true);
    assert.deepEqual(payload.changed, []);

    const shown = capture(() => main(["show", "alpha-app", "--json"], root));
    const entry = JSON.parse(shown.output.join("\\n"));
    assert.equal(shown.result, 0);
    assert.equal(entry.local_path, work);
    assert.equal(entry.local_path_status, "ok");

    const headAfter = execFileSync("git", ["-C", root, "log", "-1", "--format=%H"], { encoding: "utf8" }).trim();
    assert.equal(headAfter, headBefore);
    assert.equal(execFileSync("git", ["-C", root, "status", "--porcelain"], { encoding: "utf8" }).trim(), "");
  });

  test("rejects local paths and new tags for non-repositories", () => {
    for (const id of ["alpha", "stripe"]) {
      const pathResult = update(id, undefined, ["--local-path", "/work/example", "--json"]);
      assert.equal(pathResult.result, 1, id);
      assert.ok(JSON.parse(pathResult.output.join("\\n")).error.message.includes("only for a repository"));
      const tagResult = update(id, {}, ["--new-tag", "example-tag=Example.", "--json"]);
      assert.equal(tagResult.result, 1, id);
      assert.ok(JSON.parse(tagResult.output.join("\\n")).error.message.includes("only for a repository"));
    }
  });

  test("rejects an unused new tag without writing", () => {
    const originalEntry = readFileSync(join(root, "repositories/alpha-app.toml"), "utf8");
    const originalTags = readFileSync(join(root, "tags.toml"), "utf8");
    const result = update("alpha-app", {}, ["--new-tag", "unused-tag=Unused.", "--json"]);
    assert.equal(result.result, 3);
    assert.ok(JSON.parse(result.output.join("\\n")).error.details.errors[0].includes("is not used by the entry"));
    assert.equal(readFileSync(join(root, "repositories/alpha-app.toml"), "utf8"), originalEntry);
    assert.equal(readFileSync(join(root, "tags.toml"), "utf8"), originalTags);
  });

  test("rolls back the entry, path map, and tags after full validation fails", () => {
    const originalEntry = readFileSync(join(root, "repositories/alpha-app.toml"), "utf8");
    const originalTags = readFileSync(join(root, "tags.toml"), "utf8");
    const originalPaths = 'alpha-app = "/old/path" # old path\n';
    write("local/paths.toml", originalPaths);
    const work = join(temporary, "wrong-remote");
    mkdirSync(work);
    execFileSync("git", ["init", "-q", work]);
    execFileSync("git", ["-C", work, "remote", "add", "origin", "https://example.com/other.git"]);
    const result = update(
      "alpha-app",
      { remote: "https://example.com/wanted.git", tags: ["utility", "data-pipeline"] },
      ["--local-path", work, "--new-tag", "data-pipeline=Moves data.", "--json"],
    );
    assert.equal(result.result, 3);
    assert.ok(
      JSON.parse(result.output.join("\\n")).error.details.errors.some((error: string) =>
        error.includes("remote does not match"),
      ),
    );
    assert.equal(readFileSync(join(root, "repositories/alpha-app.toml"), "utf8"), originalEntry);
    assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), originalPaths);
    assert.equal(readFileSync(join(root, "tags.toml"), "utf8"), originalTags);
  });

  test("does not overwrite files changed before rollback", () => {
    const store = new TomlStore(root, chartsRoot);
    const updated = store.updateEntry(
      "repository",
      "alpha-app",
      { description: "Updated.", tags: ["utility", "data-pipeline"] },
      ["description", "tags"],
      "/work/new-path",
      [{ name: "data-pipeline", description: "Moves data." }],
    );
    assert.equal(updated.status, "updated");
    writeAt(root, "repositories/alpha-app.toml", "external entry change\n");
    writeAt(root, "local/paths.toml", "external path change\n");
    writeAt(root, "tags.toml", "external tag change\n");
    const errors = updated.rollback();
    assert.ok(errors.includes("repository alpha-app changed during rollback and was not restored"));
    assert.ok(errors.includes("the local paths changed during rollback and could not be restored"));
    assert.ok(errors.includes("the tag list changed during rollback and could not be restored"));
    assert.equal(readFileSync(join(root, "repositories/alpha-app.toml"), "utf8"), "external entry change\n");
    assert.equal(readFileSync(join(root, "local/paths.toml"), "utf8"), "external path change\n");
    assert.equal(readFileSync(join(root, "tags.toml"), "utf8"), "external tag change\n");
  });

  test("rejects key with an unknown-field error and keeps the entry file", () => {
    const file = join(root, "repositories/alpha-app.toml");
    const before = readFileSync(file, "utf8");
    const result = update("alpha-app", { key: "ABC" }, ["--json"]);
    assert.equal(result.result, 3);
    assert.ok(
      JSON.parse(result.output.join("\\n")).error.details.errors.includes(
        "repository alpha-app: unknown field(s): key",
      ),
    );
    assert.equal(readFileSync(file, "utf8"), before);
  });

  test("reports no change and returns JSON usage errors", () => {
    const noChange = update("alpha-app", { description: "Alpha application." });
    assert.equal(noChange.result, 0);
    assert.ok(noChange.output[0].includes("No change"));
    const emptyData = update("alpha-app", {});
    assert.equal(emptyData.result, 0);
    assert.ok(emptyData.output[0].includes("No change"));

    const noOptions = capture(() => main(["set", "alpha-app", "--json"], root));
    assert.equal(noOptions.result, 1);
    assert.equal(JSON.parse(noOptions.output.join("\\n")).error.code, "usage");
    const missingId = capture(() => main(["set", "--json"], root));
    assert.equal(missingId.result, 1);
    assert.equal(JSON.parse(missingId.output.join("\\n")).error.code, "usage");
    const replaceKey = capture(() => main(["set", "alpha-app", "--data", "{}", "--replace-key", "--json"], root));
    assert.equal(replaceKey.result, 1);
    assert.deepEqual(
      [JSON.parse(replaceKey.output.join("\\n")).error.code, JSON.parse(replaceKey.output.join("\\n")).error.message],
      ["usage", "unknown option: --replace-key"],
    );
    const repeated = capture(() => main(["set", "alpha-app", "--data", "{}", "--data", "{}", "--json"], root));
    assert.equal(repeated.result, 1);
    assert.ok(JSON.parse(repeated.output.join("\\n")).error.message.includes("used only once"));
    const badJson = capture(() => main(["set", "alpha-app", "--data", "{", "--json"], root));
    assert.equal(badJson.result, 1);
    assert.ok(JSON.parse(badJson.output.join("\\n")).error.message.includes("not valid JSON"));
  });
});

describe("catalog commands", () => {
  test("derives system dependencies from repository dependencies", () => {
    const catalog = new CatalogIndex(new TomlStore(root, chartsRoot).load());
    const result = dependenciesFor(catalog, catalog.get("alpha")!);
    assert.deepEqual(result.system_dependencies, [{ id: "beta", type: "system", via_repositories: ["alpha-app"] }]);
    assert.deepEqual(
      (result.dependencies as Array<{ id: string }>).map((edge) => edge.id),
      ["beta-lib", "stripe"],
    );
  });

  test("finds reverse dependencies for repositories, externals, and systems", () => {
    const catalog = new CatalogIndex(new TomlStore(root, chartsRoot).load());
    const repository = reverseDependencies(catalog, catalog.get("beta-lib")!);
    const external = reverseDependencies(catalog, catalog.get("stripe")!);
    const system = reverseDependencies(catalog, catalog.get("beta")!);

    assert.deepEqual(
      new Set((repository.dependents as Array<{ id: string }>).map((item) => item.id)),
      new Set(["alpha-app", "gamma-app"]),
    );
    assert.deepEqual(
      (external.dependents as Array<{ id: string }>).map((item) => item.id),
      ["alpha-app"],
    );
    assert.deepEqual(
      new Set((system.dependents as Array<{ id: string; type: string }>).map((item) => `${item.type}:${item.id}`)),
      new Set(["repository:alpha-app", "repository:gamma-app", "system:alpha", "system:gamma"]),
    );
  });

  test("does not show an unchecked local path", () => {
    const work = join(root, "local-work");
    mkdirSync(work);
    execFileSync("git", ["init", "-q", work]);
    write("local/paths.toml", `alpha-app = "${work}"\n`);
    const result = showEntry(
      { index: new CatalogIndex(new TomlStore(root, chartsRoot).load()), git: new GitCli(root) },
      new CatalogIndex(new TomlStore(root, chartsRoot).load()).get("alpha-app")!,
    );
    assert.equal(result.local_path, work);
    assert.equal(result.local_path_status, "ok");
  });

  test("returns JSON from find", () => {
    const { result, output } = capture(() => main(["find", "alpha", "--json"], root));
    const payload = JSON.parse(output.join("\n"));
    assert.equal(result, 0);
    assert.deepEqual(
      payload.entries.map((entry: { id: string }) => entry.id),
      ["alpha-app", "alpha"],
    );
  });

  test("matches externals without a status as active", () => {
    write("externals/old-api.toml", 'description = "Retired API."\nstatus = "archived"\n');
    const { result, output } = capture(() => main(["find", "--status", "active", "--json"], root));
    const payload = JSON.parse(output.join("\n"));
    assert.equal(result, 0);
    const externals = payload.entries.filter((entry: { type: string }) => entry.type === "external");
    assert.deepEqual(
      externals.map((entry: { id: string }) => entry.id),
      ["stripe"],
    );
  });

  test("lists archived externals in the status filter", () => {
    write("externals/old-api.toml", 'description = "Retired API."\nstatus = "archived"\n');
    const { result, output } = capture(() => main(["find", "--status", "archived"], root));
    assert.equal(result, 0);
    assert.deepEqual(output, ["external old-api — old-api — Retired API."]);
  });

  test("rejects deps for external entries", () => {
    const errors: string[] = [];
    const original = console.error;
    console.error = (...values: unknown[]) => errors.push(values.map(String).join(" "));
    try {
      assert.equal(main(["deps", "stripe"], root), 1);
    } finally {
      console.error = original;
    }
    assert.ok(errors[0].includes("not external entries"));
  });

  /** A child-process environment whose catalog registry is empty, not this machine's. */
  function isolatedEnv(): NodeJS.ProcessEnv {
    return { ...process.env, XDG_CONFIG_HOME: join(temporary, "isolated-config") };
  }

  /** Copies the Charts command and code into the named catalog fixture. */
  function installCommand(): void {
    for (const folder of ["bin", "scripts", "src"])
      cpSync(join(REPO_ROOT, folder), join(root, folder), { recursive: true });
    copyFileSync(join(REPO_ROOT, "package.json"), join(root, "package.json"));
    symlinkSync(join(REPO_ROOT, "node_modules"), join(root, "node_modules"));
  }

  /** Runs the `charts` command through a symbolic link, from a folder outside Charts. */
  function registeredEnv(): NodeJS.ProcessEnv {
    const configHome = join(temporary, "registered-config");
    const remote = execFileSync("git", ["-C", root, "remote", "get-url", "origin"], { encoding: "utf8" }).trim();
    new FileCatalogRegistry(join(configHome, "nautilus-charts", "catalogs.json")).register({
      name: "nautilus",
      path: root,
      remote,
    });
    return { ...process.env, XDG_CONFIG_HOME: configHome };
  }

  function runLinked(args: string[], env = isolatedEnv()) {
    const binFolder = join(temporary, "local-bin");
    mkdirSync(binFolder, { recursive: true });
    const link = join(binFolder, "charts");
    rmSync(link, { force: true });
    symlinkSync(join(root, "bin/charts.js"), link);
    const cwd = join(temporary, "elsewhere");
    mkdirSync(cwd, { recursive: true });
    return spawnSync(link, args, { cwd, encoding: "utf8", env });
  }

  test("the charts command runs through a symbolic link from another folder like the script", () => {
    installCommand();
    const env = registeredEnv();
    const linked = runLinked(["find", "--catalog", "nautilus", "--json"], env);
    const script = spawnSync(
      process.execPath,
      [realpathSync(join(root, "scripts/charts.ts")), "find", "--catalog", "nautilus", "--json"],
      { cwd: root, encoding: "utf8", env },
    );
    assert.equal(script.status, 0, script.stdout + script.stderr);
    assert.equal(linked.status, 0, linked.stdout + linked.stderr);
    assert.equal(linked.stderr, "");
    assert.equal(linked.stdout, script.stdout);
    // main runs exactly once: one JSON document.
    assert.equal(JSON.parse(linked.stdout).entries.length, 7);

    const failed = runLinked(["show", "missing", "--json"], env);
    assert.equal(failed.status, 2, failed.stdout + failed.stderr);
    assert.equal(JSON.parse(failed.stdout).error.code, "entry-not-found");
  });

  test("the charts command fails with unsupported-runtime below engines before it loads Charts", () => {
    installCommand();
    const manifest = join(root, "package.json");
    writeFileSync(manifest, readFileSync(manifest, "utf8").replace('"node": ">=26"', '"node": ">=999.1"'));
    // If the command loaded Charts, this would fail differently.
    writeFileSync(join(root, "scripts/charts.ts"), 'throw new Error("Charts was loaded");\n');
    const running = process.versions.node;
    const message = `charts needs Node 999.1.0 or later, but this is Node ${running}`;

    const json = runLinked(["find", "--json"]);
    assert.equal(json.status, 4, json.stdout + json.stderr);
    assert.equal(json.stderr, "");
    assert.deepEqual(JSON.parse(json.stdout), {
      error: { code: "unsupported-runtime", message, details: { required: "999.1.0", running } },
    });

    const text = runLinked(["find"]);
    assert.equal(text.status, 4, text.stdout + text.stderr);
    assert.equal(text.stdout, "");
    assert.equal(text.stderr, `ERROR: ${message}\n`);
  });

  test("resolves the catalog root when run from another directory", () => {
    // The catalog is git-ignored, so run a copy of the script inside the fixture.
    mkdirSync(join(root, "scripts"));
    copyFileSync(join(REPO_ROOT, "scripts/charts.ts"), join(root, "scripts/charts.ts"));
    cpSync(join(REPO_ROOT, "src"), join(root, "src"), { recursive: true });
    symlinkSync(join(REPO_ROOT, "node_modules"), join(root, "node_modules"));
    const otherDirectory = mkdtempSync(join(tmpdir(), "charts-cwd-"));
    try {
      const output = execFileSync(
        process.execPath,
        [realpathSync(join(root, "scripts/charts.ts")), "find", "alpha-app", "--json"],
        { cwd: otherDirectory, encoding: "utf8", env: registeredEnv() },
      );
      const payload = JSON.parse(output);
      assert.ok(payload.entries.some((entry: { id: string }) => entry.id === "alpha-app"));
    } finally {
      rmSync(otherDirectory, { recursive: true, force: true });
    }
  });
});

describe("typed errors", () => {
  /** Runs a command with and without --json and returns both outcomes. */
  function both(argv: string[]) {
    return { json: capture(() => main([...argv, "--json"], root)), text: capture(() => main(argv, root)) };
  }

  /** Checks the error object on stdout with --json, the message on stderr without, and the exit code. */
  function assertError(argv: string[], code: string, exitCode: number, message: string) {
    const { json, text } = both(argv);
    assert.equal(json.result, exitCode, argv.join(" "));
    assert.deepEqual(json.errors, []);
    const payload = JSON.parse(json.output.join("\n"));
    assert.deepEqual(Object.keys(payload), ["error"]);
    assert.deepEqual(Object.keys(payload.error), ["code", "message", "details"]);
    assert.equal(payload.error.code, code);
    assert.equal(payload.error.message, message);
    assert.equal(text.result, exitCode, argv.join(" "));
    assert.equal(text.errors.at(-1), `ERROR: ${message}`);
    return payload.error;
  }

  test("a usage error exits with 1", () => {
    assertError(["show", "alpha", "--verbose"], "usage", 1, "unknown option: --verbose");
  });

  test("a missing entry exits with 2", () => {
    assertError(["show", "missing"], "entry-not-found", 2, "unknown entry ID: missing");
  });

  test("tracks new entries in the named catalog", () => {
    const result = capture(() =>
      main(["add", "system", "unignored", "--data", '{"description":"Example."}', "--json"], root),
    );
    assert.equal(result.result, 0, result.output.join("\\n"));
    assert.equal(existsSync(join(root, "systems/unignored.toml")), true);
    assert.equal(
      execFileSync("git", ["-C", root, "ls-files", "systems/unignored.toml"], { encoding: "utf8" }).trim(),
      "systems/unignored.toml",
    );
  });

  test("a failed catalog write exits with 4", (context) => {
    if (process.getuid?.() === 0) return context.skip("root can write to a read-only folder");
    chmodSync(join(root, "systems"), 0o555);
    try {
      const { json, text } = both(["add", "system", "unwritable", "--data", '{"description":"Unwritable."}']);
      for (const outcome of [json, text]) assert.equal(outcome.result, 4);
      const payload = JSON.parse(json.output.join("\n"));
      assert.equal(payload.error.code, "external");
      assert.match(payload.error.message, /^could not add system unwritable: /);
      assert.ok(payload.error.details.errors.length > 0);
      assert.match(text.errors.at(-1)!, /^ERROR: could not add system unwritable: /);
    } finally {
      chmodSync(join(root, "systems"), 0o755);
    }
  });

  test("show, deps, and rdeps give entry-not-found with the ID for an unknown ID", () => {
    for (const command of ["show", "deps", "rdeps"]) {
      const error = assertError([command, "missing"], "entry-not-found", 2, "unknown entry ID: missing");
      assert.deepEqual(error.details, { id: "missing" }, command);
    }
  });

  test("add and set give invalid-entry with the validation errors and warnings", () => {
    write("externals/old-api.toml", 'description = "Retired API."\nstatus = "archived"\n');
    const added = assertError(
      [
        "add",
        "repository",
        "bad-repo",
        "--data",
        JSON.stringify({ description: "Bad.", tags: ["unknown"], "depends-on": [{ id: "old-api" }] }),
      ],
      "invalid-entry",
      3,
      "could not add repository bad-repo: validation failed",
    );
    assert.deepEqual(added.details, {
      errors: ['repository bad-repo: tag "unknown" is not defined in the tag list'],
      warnings: ['repository bad-repo: depends-on[0] points to archived entry "old-api"'],
    });
    const updated = assertError(
      ["set", "beta-lib", "--data", JSON.stringify({ system: "missing" })],
      "invalid-entry",
      3,
      "could not set repository beta-lib: validation failed",
    );
    assert.deepEqual(updated.details, {
      errors: ['repository beta-lib: system "missing" does not name a system'],
      warnings: [],
    });
  });

  test("deps on an external entry is a usage error with the ID", () => {
    const error = assertError(
      ["deps", "stripe"],
      "usage",
      1,
      "deps supports repositories and systems, not external entries: stripe",
    );
    assert.deepEqual(error.details, { id: "stripe" });
  });

  test("-h as an option value is not a request for help", () => {
    const result = capture(() => main(["set", "alpha-app", "--local-path", "-h", "--json"], root));
    assert.equal(result.result, 3, result.output.join("\n"));
    assert.equal(JSON.parse(result.output.join("\n")).error.code, "invalid-entry");
    assert.ok(capture(() => main(["-h"], root)).output[0].startsWith("Usage: charts"));
  });

  test("--json before the command applies to it", () => {
    const result = capture(() => main(["--json", "find", "alpha-app"], root));
    assert.equal(result.result, 0, result.errors.join("\n"));
    assert.deepEqual(
      JSON.parse(result.output.join("\n")).entries.map((entry: { id: string }) => entry.id),
      ["alpha-app"],
    );
  });

  test("an error that is not a Charts error is external", () => {
    const json = capture(() => renderError(true, new Error("disk full")));
    assert.equal(json.result, 4);
    assert.deepEqual(JSON.parse(json.output.join("\n")), {
      error: { code: "external", message: "disk full", details: {} },
    });
    const text = capture(() => renderError(false, "odd"));
    assert.deepEqual([text.result, text.output, text.errors], [4, [], ["ERROR: odd"]]);
  });
});

describe("check and the sync state of a catalog", () => {
  const git = (path: string, ...args: string[]) => execFileSync("git", ["-C", path, ...args], { encoding: "utf8" });

  /** Pushes the fixture catalog, then records a sync attempt so that reads do not sync first. */
  function pushedCatalog(): string {
    git(root, "push", "--quiet", "origin", "HEAD");
    new FileCatalogSyncState(`${registryPath}.sync-state.json`).markAttemptedAt("nautilus", Date.now());
    const peer = join(temporary, "peer");
    new CatalogGitCli().clone(peer, git(root, "remote", "get-url", "origin").trim());
    git(peer, "config", "user.name", "Charts Test");
    git(peer, "config", "user.email", "charts@example.com");
    return peer;
  }

  const runCheck = () =>
    capture(() => runCharts(["check", "--catalog", "nautilus", "--json"], chartsRoot, registryPath, 3_600_000));

  test("passes with a warning for a catalog that is only ahead", () => {
    pushedCatalog();
    write("systems/delta.toml", 'description = "Delta system."\n');
    const result = runCheck();
    assert.equal(result.result, 0, result.output.join("\n"));
    assert.ok(
      JSON.parse(result.output.join("\\n")).warnings.some((warning: string) => warning.includes("ahead of its remote")),
    );
  });

  test("fails with exit 3 for a diverged catalog", () => {
    const peer = pushedCatalog();
    writeAt(peer, "systems/remote-only.toml", 'description = "Remote only."\n');
    git(peer, "add", "-A");
    git(peer, "commit", "--quiet", "-m", "Remote change");
    git(peer, "push", "--quiet", "origin", "HEAD");
    write("systems/delta.toml", 'description = "Delta system."\n');
    git(root, "fetch", "--quiet", "origin");
    const result = runCheck();
    assert.equal(result.result, 3, result.output.join("\n"));
    assert.ok(
      JSON.parse(result.output.join("\\n")).errors.some((error: string) =>
        error.includes("has diverged from its remote"),
      ),
    );
  });
});

describe("due reads heal a catalog", () => {
  const git = (path: string, ...args: string[]) =>
    execFileSync("git", ["-C", path, ...args], { encoding: "utf8" }).trim();

  /** Pushes the fixture catalog and returns a peer clone that can push to the same remote. */
  function peerClone(): string {
    git(root, "push", "--quiet", "origin", "HEAD");
    const peer = join(temporary, "peer");
    new CatalogGitCli().clone(peer, git(root, "remote", "get-url", "origin"));
    git(peer, "config", "user.name", "Charts Test");
    git(peer, "config", "user.email", "charts@example.com");
    return peer;
  }

  function peerCommit(peer: string, file: string, text: string): void {
    writeAt(peer, file, text);
    git(peer, "add", "--", file);
    git(peer, "commit", "--quiet", "-m", `Peer ${file}`);
    git(peer, "push", "--quiet", "origin", "HEAD");
  }

  const readNow = () =>
    capture(() => runCharts(["find", "missing", "--catalog", "nautilus", "--json"], chartsRoot, registryPath, 0));
  const listed = () =>
    JSON.parse(capture(() => runCharts(["catalog", "list", "--json"], chartsRoot, registryPath)).output.join("\\n"))
      .catalogs[0].sync as { state: string; ahead: number | null; behind: number | null; last_synced: string | null };

  test("pushes the unpushed commit of a diverged clone, and its state becomes in-sync", () => {
    const peer = peerClone();
    peerCommit(peer, "systems/remote-only.toml", 'description = "Remote only."\n');
    write("systems/local-only.toml", 'description = "Local only."\n');
    git(root, "fetch", "--quiet", "origin");
    assert.equal(listed().state, "diverged");
    assert.equal(listed().last_synced, null);

    const result = readNow();
    assert.equal(result.result, 0, result.errors.join("\n"));
    assert.deepEqual(result.errors, []);
    assert.deepEqual(listed().state, "in-sync");
    assert.notEqual(listed().last_synced, null);
    assert.equal(git(root, "rev-parse", "HEAD"), git(join(temporary, "nautilus.git"), "rev-parse", "HEAD"));
    assert.ok(existsSync(join(root, "systems", "remote-only.toml")));
  });

  test("warns about a conflict, returns the normal result, and leaves the local commits unchanged", () => {
    const peer = peerClone();
    peerCommit(peer, "systems/alpha.toml", 'description = "Remote alpha."\n');
    write("systems/alpha.toml", 'description = "Local alpha."\n');
    const head = git(root, "rev-parse", "HEAD");

    const result = readNow();
    assert.equal(result.result, 0);
    assert.deepEqual(JSON.parse(result.output.join("\\n")), { entries: [] });
    assert.match(result.errors.join("\n"), /WARNING: catalog "nautilus" could not sync: .*alpha/);
    assert.equal(git(root, "rev-parse", "HEAD"), head);
    assert.equal(existsSync(join(root, ".git", "rebase-merge")), false);
    assert.equal(listed().last_synced, null);
  });
});
