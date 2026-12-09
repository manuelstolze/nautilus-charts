#!/usr/bin/env node
// Tags HEAD with v<version> from package.json when the remote `origin`
// has no such tag yet. The tag-version workflow runs it on pushes to main.
// It uses Node alone, so a test can run it against a local bare remote.
// It exits non-zero when package.json has no version or a Git command
// fails. Rule III of the constitution binds the charts script, not this.
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Runs a Git command in the current directory and returns its output.
 * @param {string[]} args
 * @returns {string}
 */
function git(args) {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}

const manifest = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
if (typeof manifest.version !== "string" || manifest.version === "") {
  console.error("tag-version: package.json has no version");
  process.exit(1);
}
const tag = `v${manifest.version}`;

let created = false;

try {
  if (git(["ls-remote", "--tags", "origin", `refs/tags/${tag}`]).trim() !== "") {
    console.log(`${tag} already exists on origin; nothing to do`);
  } else {
    // --force moves a stale local tag; the lease prevents replacing a raced tag.
    git(["tag", "--force", tag]);
    try {
      git(["push", `--force-with-lease=refs/tags/${tag}:`, "origin", `refs/tags/${tag}`]);
      created = true;
      console.log(`created and pushed ${tag}`);
    } catch (error) {
      if (git(["ls-remote", "--tags", "origin", `refs/tags/${tag}`]).trim() === "") throw error;
      console.log(`${tag} already exists on origin; nothing to do`);
    }
  }

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `created=${created}\ntag=${tag}\n`);
  }
} catch (error) {
  console.error(`tag-version: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
