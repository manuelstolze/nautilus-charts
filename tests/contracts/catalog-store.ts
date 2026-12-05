import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { CatalogStore } from "../../src/commands/ports.ts";
import { localPathReplacementWarning, type Data, type Kind } from "../../src/domain/entry.ts";

/** The catalog files a store starts with. `unreadable` lists entry files that are not valid TOML. */
export type StoreSetup = {
  entries?: Array<{ kind: Kind; id: string; data: Data }>;
  tags?: Data | null;
  localPaths?: Data | null;
  unreadable?: string[];
};

/** Builds a store over the given catalog files. Each call gets a fresh catalog. */
export type StoreFactory = (setup: StoreSetup) => CatalogStore;

/**
 * The CatalogStore contract: what use cases rely on from any store.
 * Run it against the in-memory fake and against the real TOML store.
 */
export function catalogStoreContract(name: string, makeStore: StoreFactory): void {
  describe(`CatalogStore contract: ${name}`, () => {
    test("loads entries in type order, then by file, with their tags and local paths", () => {
      const store = makeStore({
        entries: [
          { kind: "external", id: "stripe", data: { name: "Stripe" } },
          { kind: "repository", id: "beta-lib", data: { name: "Beta", tags: ["utility"] } },
          { kind: "system", id: "alpha", data: { name: "Alpha" } },
          { kind: "repository", id: "alpha-app", data: { name: "Alpha App" } },
        ],
        tags: { utility: "Shared tools." },
        localPaths: { "alpha-app": "/work/alpha-app" },
      });
      const snapshot = store.load();
      assert.deepEqual(
        snapshot.entries.map(({ kind, id, file }) => [kind, id, file]),
        [
          ["system", "alpha", "systems/alpha.toml"],
          ["repository", "alpha-app", "repositories/alpha-app.toml"],
          ["repository", "beta-lib", "repositories/beta-lib.toml"],
          ["external", "stripe", "externals/stripe.toml"],
        ],
      );
      assert.deepEqual(plain(snapshot.entries[2].data), { name: "Beta", tags: ["utility"] });
      assert.deepEqual(plain(snapshot.tags), { utility: "Shared tools." });
      assert.equal(snapshot.tagsExists, true);
      assert.deepEqual(plain(snapshot.localPaths), { "alpha-app": "/work/alpha-app" });
      assert.equal(snapshot.localPathsExists, true);
      assert.deepEqual(snapshot.loadErrors, []);
    });

    test("reports a missing tag list and local paths file as absent", () => {
      const snapshot = makeStore({ tags: null, localPaths: null }).load();
      assert.deepEqual(snapshot.entries, []);
      assert.equal(snapshot.tagsExists, false);
      assert.equal(snapshot.localPathsExists, false);
      assert.equal(snapshot.localPaths, null);
    });

    test("turns an unreadable entry file into a load error, and the file still exists", () => {
      const store = makeStore({ unreadable: ["systems/broken.toml"] });
      const snapshot = store.load();
      assert.deepEqual(snapshot.entries, []);
      assert.equal(snapshot.loadErrors.length, 1);
      assert.match(snapshot.loadErrors[0], /^system broken: invalid TOML: /);
      assert.equal(store.entryFileExists("broken"), true);
    });

    test("knows which entry files exist under any type", () => {
      const store = makeStore({ entries: [{ kind: "external", id: "stripe", data: { name: "Stripe" } }] });
      assert.equal(store.entryFileExists("stripe"), true);
      assert.equal(store.entryFileExists("absent"), false);
    });

    test("creates an entry with its local path and new tags, and rolls all of it back", () => {
      const store = makeStore({ tags: { utility: "Shared tools." }, localPaths: null });
      const created = store.createEntry(
        "repository",
        "alpha-app",
        { name: "Alpha App", tags: ["web"] },
        "/work/alpha-app",
        [{ name: "web", description: "Web apps." }],
      );
      assert.equal(created.status, "created");
      if (created.status !== "created") return;
      assert.equal(created.path, "repositories/alpha-app.toml");
      assert.deepEqual(created.warnings, []);
      const written = store.load();
      assert.deepEqual(plain(written.entries.map(({ id, data }) => ({ id, data }))), [
        { id: "alpha-app", data: { name: "Alpha App", tags: ["web"] } },
      ]);
      assert.deepEqual(plain(written.localPaths), { "alpha-app": "/work/alpha-app" });
      assert.deepEqual(plain(written.tags), { utility: "Shared tools.", web: "Web apps." });

      assert.deepEqual(created.rollback(), []);
      const restored = store.load();
      assert.deepEqual(restored.entries, []);
      assert.equal(store.entryFileExists("alpha-app"), false);
      assert.equal(restored.localPathsExists, false);
      assert.deepEqual(plain(restored.tags), { utility: "Shared tools." });
    });

    test("warns when a new entry replaces an existing local path", () => {
      const store = makeStore({ localPaths: { "alpha-app": "/old/alpha-app" } });
      const created = store.createEntry("repository", "alpha-app", { name: "Alpha App" }, "/work/alpha-app");
      assert.equal(created.status, "created");
      if (created.status !== "created") return;
      assert.deepEqual(created.warnings, [localPathReplacementWarning("alpha-app")]);
      assert.deepEqual(plain(store.load().localPaths), { "alpha-app": "/work/alpha-app" });
      assert.deepEqual(created.rollback(), []);
      assert.deepEqual(plain(store.load().localPaths), { "alpha-app": "/old/alpha-app" });
    });

    test("updates only the changed fields and rolls the update back", () => {
      const store = makeStore({
        entries: [{ kind: "system", id: "alpha", data: { name: "Alpha", description: "Old." } }],
      });
      const updated = store.updateEntry("system", "alpha", { name: "Ignored", description: "New." }, ["description"]);
      assert.equal(updated.status, "updated");
      if (updated.status !== "updated") return;
      assert.equal(updated.path, "systems/alpha.toml");
      assert.deepEqual(plain(store.load().entries[0].data), { name: "Alpha", description: "New." });
      assert.deepEqual(updated.rollback(), []);
      assert.deepEqual(plain(store.load().entries[0].data), { name: "Alpha", description: "Old." });
    });

    test("refuses to update an entry that does not exist", () => {
      const updated = makeStore({}).updateEntry("system", "absent", { name: "Absent" }, ["name"]);
      assert.equal(updated.status, "invalid");
      if (updated.status !== "invalid") return;
      assert.equal(updated.path, "systems/absent.toml");
      assert.equal(updated.errors.length, 1);
      assert.match(updated.errors[0], /^cannot read system absent: /);
    });
  });
}

/** A JSON copy, so values compare equal whatever prototype a store gives its tables. */
function plain(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}
