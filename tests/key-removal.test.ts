import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { planKeyRemoval } from "../src/adapters/key-removal.ts";
import { removeTomlField } from "../src/adapters/toml-lines.ts";

describe("TOML field removal", () => {
  test("removes only the field line and keeps comments, blank lines, and other fields", () => {
    const text = '# header\ndescription = "Shop."\n# about the key\nkey = "SHP"  # note\n\nsystem = "shop"\n';
    assert.deepEqual(removeTomlField(text, "key"), {
      text: '# header\ndescription = "Shop."\n# about the key\n\nsystem = "shop"\n',
      removed: 'key = "SHP"  # note',
    });
  });

  test("keeps a byte-order mark, CRLF endings, and quoted keys", () => {
    assert.deepEqual(removeTomlField('\uFEFF"key" = \'SHP\'\r\ndescription = "Shop."\r\n', "key"), {
      text: '\uFEFFdescription = "Shop."\r\n',
      removed: "\"key\" = 'SHP'",
    });
  });

  test("returns the text unchanged when the field is absent", () => {
    const text = 'description = "Shop."\nticket-key = "SHP"\n';
    assert.deepEqual(removeTomlField(text, "key"), { text, removed: null });
  });

  test("refuses dotted, duplicate, multi-line, and table-section fields", () => {
    assert.deepEqual(removeTomlField('key.part = "A"\n', "key"), { error: "dotted-key" });
    assert.deepEqual(removeTomlField('key = "A"\nkey = "B"\n', "key"), { error: "duplicate-field" });
    assert.deepEqual(removeTomlField('key = [\n  "A",\n]\n', "key"), { error: "multi-line-value" });
    assert.deepEqual(removeTomlField('key = "A"\n[table]\n', "key"), { error: "table-section" });
  });
});

describe("key removal plan", () => {
  test("plans the keyed entries and skips entries without a key", () => {
    const plan = planKeyRemoval([
      {
        id: "shop-app",
        file: "repositories/shop-app.toml",
        text: 'description = "App."\n# key comment\nkey = "SHP"\n',
      },
      { id: "plain", file: "repositories/plain.toml", text: 'description = "Plain."\n' },
      { id: "shop-lib", file: "repositories/shop-lib.toml", text: 'description = "Lib."\nkey = "LIB" # copied\n' },
    ]);
    assert.deepEqual(plan, {
      removals: [
        {
          id: "shop-app",
          file: "repositories/shop-app.toml",
          key: "SHP",
          text: 'description = "App."\n# key comment\n',
        },
        { id: "shop-lib", file: "repositories/shop-lib.toml", key: "LIB", text: 'description = "Lib."\n' },
      ],
      errors: [],
    });
  });

  test("reports an entry whose key cannot be removed line by line", () => {
    const plan = planKeyRemoval([
      { id: "odd", file: "repositories/odd.toml", text: 'description = "Odd."\nkey = """\nSHP"""\n' },
    ]);
    assert.deepEqual(plan, {
      removals: [],
      errors: ["repository odd: cannot remove key (multi-line-value); edit repositories/odd.toml by hand"],
    });
  });
});
