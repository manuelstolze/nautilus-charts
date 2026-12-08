#!/usr/bin/env node
// One-time cleanup: removes the leftover repository `key` lines from a named
// catalog. Run it as `npm run remove-keys -- --catalog <name> [--apply]`.
// It is a dry run by default; --apply rewrites the files, validates the
// catalog, and commits once in the catalog repository.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { FileCatalogRegistry, defaultCatalogRegistryPath } from "../src/adapters/catalog-registry.ts";
import { planKeyRemoval } from "../src/adapters/key-removal.ts";
import { checkCatalog } from "../src/commands/check.ts";
import { errorMessage } from "../src/domain/entry.ts";
import { ChartsError } from "../src/domain/errors.ts";
import { buildPorts } from "./charts.ts";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const USAGE = "usage: npm run remove-keys -- --catalog <name> [--apply]";
export const COMMIT_MESSAGE = "🔧 chore(charts): remove repository keys";
const ORDER_WARNING =
  "WARNING: run --apply only after NBR-0113's migration has copied these keys into the Logbook; check with logbook key list.";

function parseOptions(argv: readonly string[]): { catalogName: string; apply: boolean } {
  let catalogName: string | undefined;
  let apply = false;
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--apply") {
      if (apply) throw new Error("--apply can be used only once");
      apply = true;
    } else if (argument === "--catalog") {
      const value = argv[index + 1];
      if (value === undefined || value.startsWith("--")) throw new Error("--catalog requires a value");
      if (catalogName !== undefined) throw new Error("--catalog can be used only once");
      catalogName = value;
      index += 1;
    } else {
      throw new Error(`unknown argument: ${argument}`);
    }
  }
  if (catalogName === undefined) throw new Error("--catalog is required");
  return { catalogName, apply };
}

/** The script entry point. The optional paths support isolated local tests. */
export function main(argv = process.argv.slice(2), root = ROOT, registryPath?: string): number {
  let options: { catalogName: string; apply: boolean };
  try {
    options = parseOptions(argv);
  } catch (error) {
    console.error(`ERROR: ${errorMessage(error)}`);
    console.error(USAGE);
    return 1;
  }
  try {
    const registry = new FileCatalogRegistry(registryPath ?? defaultCatalogRegistryPath());
    const ports = buildPorts(
      { command: "check", json: false, catalogName: options.catalogName },
      resolve(root),
      registry,
    );
    const catalogPath = ports.catalogPath!;
    const snapshot = ports.store.load();
    const sources = snapshot.entries
      .filter((entry) => entry.kind === "repository" && Object.hasOwn(entry.data, "key"))
      .map((entry) => ({ id: entry.id, file: entry.file, text: readFileSync(join(catalogPath, entry.file), "utf8") }));
    const plan = planKeyRemoval(sources);

    if (plan.errors.length) {
      for (const error of plan.errors) console.error(`ERROR: ${error}`);
      console.error("ERROR: nothing was changed");
      return 3;
    }
    if (plan.removals.length === 0) {
      console.log(`No key lines in catalog ${JSON.stringify(options.catalogName)}; nothing to do`);
      return 0;
    }
    console.error(ORDER_WARNING);
    for (const removal of plan.removals) console.log(`remove key ${removal.key} from ${removal.id}`);
    if (!options.apply) {
      console.log(`Dry run: nothing was changed. Pass --apply to remove ${plan.removals.length} key line(s).`);
      return 0;
    }

    const files = plan.removals.map(({ file }) => file);
    ports.catalogGit!.assertWriteClean(catalogPath, files);
    const originals = new Map(files.map((file) => [file, readFileSync(join(catalogPath, file), "utf8")]));
    const restore = () => {
      for (const [file, text] of originals) writeFileSync(join(catalogPath, file), text, "utf8");
    };
    for (const removal of plan.removals) writeFileSync(join(catalogPath, removal.file), removal.text, "utf8");

    const finding = checkCatalog(ports);
    if (finding.errors.length) {
      restore();
      for (const error of finding.errors) console.error(`ERROR: ${error}`);
      console.error("ERROR: the catalog does not pass check after the removal; nothing was changed");
      return 3;
    }
    try {
      ports.catalogGit!.commit(catalogPath, files, COMMIT_MESSAGE);
    } catch (error) {
      restore();
      console.error(`ERROR: could not commit the catalog write: ${errorMessage(error)}; nothing was changed`);
      return 2;
    }
    try {
      ports.catalogGit!.syncWrite(catalogPath, ports.catalogRemote!);
    } catch (error) {
      if (error instanceof ChartsError && error.code === "sync-conflict") {
        console.error(`ERROR: ${error.message}`);
        return 4;
      }
      console.error(`WARNING: catalog ${JSON.stringify(options.catalogName)} could not sync; local changes were kept`);
    }
    console.log(
      `Removed ${plan.removals.length} key line(s) and committed in catalog ${JSON.stringify(options.catalogName)}`,
    );
    return 0;
  } catch (error) {
    console.error(`ERROR: ${errorMessage(error)}`);
    return 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = main();
}
