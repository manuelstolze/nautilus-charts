import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import { FileCatalogSyncState } from "../src/adapters/catalog-sync-state.ts";

let directory = "";
let path = "";
beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "charts-sync-state-"));
  path = join(directory, "state.json");
});
afterEach(() => rmSync(directory, { recursive: true, force: true }));

describe("catalog sync state file", () => {
  test("records the last successful sync apart from the last attempt, at version 1", () => {
    const state = new FileCatalogSyncState(path);
    assert.equal(state.lastSyncedAt("shop"), null);
    state.markAttemptedAt("shop", 1_000);
    assert.equal(state.lastSyncedAt("shop"), null);
    state.markSyncedAt("shop", 900);
    assert.equal(state.lastAttemptedAt("shop"), 1_000);
    assert.equal(state.lastSyncedAt("shop"), 900);
    state.markAttemptedAt("shop", 2_000);
    assert.equal(state.lastSyncedAt("shop"), 900);
    assert.equal(JSON.parse(readFileSync(path, "utf8")).version, 1);
  });

  test("reads a file without lastSyncedAt as null", () => {
    writeFileSync(path, JSON.stringify({ version: 1, lastAttemptedAt: { shop: 5 } }), "utf8");
    const state = new FileCatalogSyncState(path);
    assert.equal(state.lastSyncedAt("shop"), null);
    assert.equal(state.lastAttemptedAt("shop"), 5);
    state.markSyncedAt("shop", 7);
    assert.equal(state.lastAttemptedAt("shop"), 5);
    assert.equal(state.lastSyncedAt("shop"), 7);
  });

  test("rejects an invalid lastSyncedAt", () => {
    writeFileSync(path, JSON.stringify({ version: 1, lastAttemptedAt: {}, lastSyncedAt: { shop: -1 } }), "utf8");
    assert.throws(() => new FileCatalogSyncState(path).lastSyncedAt("shop"), /invalid timestamp/);
  });
});
