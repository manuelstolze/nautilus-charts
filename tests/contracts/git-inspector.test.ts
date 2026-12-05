import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after } from "node:test";
import { GitCli } from "../../src/adapters/git-cli.ts";
import { FakeGit } from "../fakes/fake-git.ts";
import { gitInspectorContract, type GitSetup } from "./git-inspector.ts";

const scratch = mkdtempSync(join(tmpdir(), "charts-git-contract-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

gitInspectorContract("FakeGit", ({ repositories = {}, notIgnored }) => {
  const pathOf = (name: string) => `/work/${name}`;
  const byPath = Object.fromEntries(Object.entries(repositories).map(([name, remotes]) => [pathOf(name), remotes]));
  return { git: new FakeGit({ repositories: byPath, ...(notIgnored ? { notIgnored } : {}) }), pathOf };
});
gitInspectorContract("GitCli", (setup) => {
  const root = writeRepositories(setup);
  return { git: new GitCli(join(root, "catalog")), pathOf: (name) => join(root, name) };
});

/** Creates a catalog repository that ignores `local/`, and one Git repository per name with its remotes. */
function writeRepositories({ repositories = {} }: GitSetup): string {
  const root = mkdtempSync(join(scratch, "setup-"));
  const catalog = join(root, "catalog");
  mkdirSync(catalog);
  git(catalog, "init", "--quiet");
  writeFileSync(join(catalog, ".gitignore"), "local/\n");
  for (const [name, remotes] of Object.entries(repositories)) {
    const path = join(root, name);
    mkdirSync(path);
    git(path, "init", "--quiet");
    for (const [index, remote] of remotes.entries()) git(path, "remote", "add", `remote${index}`, remote);
  }
  return root;
}

function git(cwd: string, ...args: string[]): void {
  execFileSync("git", args, { cwd, stdio: "ignore" });
}
