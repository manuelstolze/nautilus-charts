import { CatalogIndex } from "../domain/catalog.ts";
import { LOCAL_PATHS_FILE, type Finding } from "../domain/entry.ts";
import { validateCatalog } from "../domain/validation.ts";
import { localPathFacts, type Ports } from "./context.ts";

/** Validates the whole catalog, including local paths and ignore rules. */
export function checkCatalog({ store, git }: Ports): Finding {
  const index = new CatalogIndex(store.load());
  return validateCatalog(index.snapshot, {
    localPaths: localPathFacts(index, git),
    localPathsIgnored: git.isIgnored(LOCAL_PATHS_FILE),
  });
}

export type CheckResult = { finding: Finding };

/**
 * Checks the catalog, then reports how it relates to its remote from local Git data:
 * a diverged catalog is an error, and a catalog that is ahead is a warning.
 */
export function check(ports: Ports): CheckResult {
  const finding = checkCatalog(ports);
  const { catalogGit, catalogPath, catalogRemote, catalogName } = ports;
  if (!catalogGit || !catalogPath || !catalogRemote) return { finding };
  const status = catalogGit.syncStatus(catalogPath, catalogRemote);
  const name = JSON.stringify(catalogName);
  if (status.state === "diverged") {
    return {
      finding: {
        ...finding,
        errors: [
          ...finding.errors,
          `catalog ${name} has diverged from its remote (${status.ahead} local, ${status.behind} remote commits); run charts catalog sync ${catalogName}`,
        ],
      },
    };
  }
  if (status.state === "ahead") {
    return {
      finding: {
        ...finding,
        warnings: [
          ...finding.warnings,
          `catalog ${name} is ${status.ahead} commit(s) ahead of its remote; run charts catalog sync ${catalogName}`,
        ],
      },
    };
  }
  return { finding };
}
