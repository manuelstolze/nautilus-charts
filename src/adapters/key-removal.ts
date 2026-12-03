import { parse } from "smol-toml";
import { removeTomlField } from "./toml-lines.ts";

/** A repository entry file to plan for. `file` is its label in the catalog, such as `repositories/shop.toml`. */
export type KeyRemovalSource = { id: string; file: string; text: string };
/** One planned removal: the leftover `key` value and the file text without its line. */
export type KeyRemoval = { id: string; file: string; key: string; text: string };
export type KeyRemovalPlan = { removals: KeyRemoval[]; errors: string[] };

function keyValue(line: string): string {
  try {
    const value = parse(line).key;
    return typeof value === "string" ? value : JSON.stringify(value);
  } catch {
    return line.trim();
  }
}

/**
 * Plans the removal of the leftover `key` line from repository entry files.
 * Files without a `key` line are skipped; a file whose `key` cannot be removed
 * line by line is reported as an error and left out of the plan.
 */
export function planKeyRemoval(sources: readonly KeyRemovalSource[]): KeyRemovalPlan {
  const removals: KeyRemoval[] = [];
  const errors: string[] = [];
  for (const { id, file, text } of sources) {
    const result = removeTomlField(text, "key");
    if ("error" in result) {
      errors.push(`repository ${id}: cannot remove key (${result.error}); edit ${file} by hand`);
      continue;
    }
    if (result.removed === null) continue;
    removals.push({ id, file, key: keyValue(result.removed), text: result.text });
  }
  return { removals, errors };
}
