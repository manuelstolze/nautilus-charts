import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { after } from "node:test";
import { TomlStore } from "../../src/adapters/toml-store.ts";
import { ENTRY_DIRS, entryFile, LOCAL_PATHS_FILE, type Data } from "../../src/domain/entry.ts";
import { MemoryStore } from "../fakes/memory-store.ts";
import { catalogStoreContract, type StoreSetup } from "./catalog-store.ts";

const CHARTS_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const scratch = mkdtempSync(join(tmpdir(), "charts-store-contract-"));
after(() => rmSync(scratch, { recursive: true, force: true }));

catalogStoreContract("MemoryStore", (setup) => new MemoryStore(setup));
catalogStoreContract("TomlStore", (setup) => new TomlStore(writeCatalog(setup), CHARTS_ROOT));

/** Writes the setup as real catalog files in a fresh folder, with the entry folders a new catalog has. */
function writeCatalog({ entries = [], tags = {}, localPaths = null, unreadable = [] }: StoreSetup): string {
  const root = mkdtempSync(join(scratch, "catalog-"));
  for (const [, directory] of ENTRY_DIRS) mkdirSync(join(root, directory));
  for (const { kind, id, data } of entries) writeFile(root, entryFile(kind, id), tomlTable(data));
  for (const file of unreadable) writeFile(root, file, "name = \n");
  if (tags !== null) writeFile(root, "tags.toml", tomlTable(tags));
  if (localPaths !== null) writeFile(root, LOCAL_PATHS_FILE, tomlTable(localPaths));
  return root;
}

function writeFile(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text, "utf8");
}

/** Strings and string arrays only: their JSON form is valid TOML. */
function tomlTable(data: Data): string {
  return Object.entries(data)
    .map(([key, value]) => `${JSON.stringify(key)} = ${JSON.stringify(value)}\n`)
    .join("");
}
