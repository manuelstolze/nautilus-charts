import type { CatalogRegistration, CatalogGit } from "../commands/ports.ts";
import { ChartsError } from "../domain/errors.ts";

export interface CatalogSyncState {
  lastAttemptedAt(name: string): number | null;
  markAttemptedAt(name: string, timestamp: number): void;
  markSyncedAt(name: string, timestamp: number): void;
}

/**
 * Syncs every due registered catalog and keeps going after a failure.
 * A catalog that is ahead of or has diverged from its remote is healed:
 * Charts rebases its local commits and pushes them. A conflict is only a warning here.
 */
export function syncDueCatalogs(
  catalogs: readonly CatalogRegistration[],
  git: CatalogGit,
  state: CatalogSyncState,
  intervalMs: number,
  now = Date.now(),
): string[] {
  const warnings: string[] = [];
  for (const catalog of catalogs) {
    let lastAttemptedAt: number | null = null;
    try {
      lastAttemptedAt = state.lastAttemptedAt(catalog.name);
    } catch {
      // Any failure only costs an extra sync, and the warning reports it.
      warnings.push(`catalog ${JSON.stringify(catalog.name)} sync state could not be read; sync was attempted`);
    }
    if (lastAttemptedAt !== null && now - lastAttemptedAt < intervalMs) continue;
    let synced = false;
    try {
      healCatalog(git, catalog);
      synced = true;
    } catch (error) {
      // A read works on local data when Git cannot sync, and the warning reports it.
      warnings.push(
        error instanceof ChartsError && error.code === "sync-conflict"
          ? `catalog ${JSON.stringify(catalog.name)} could not sync: ${error.message}`
          : `catalog ${JSON.stringify(catalog.name)} could not sync; local data was kept`,
      );
    }
    try {
      state.markAttemptedAt(catalog.name, now);
      if (synced) state.markSyncedAt(catalog.name, now);
    } catch {
      // Any failure only costs an extra sync next time, and the warning reports it.
      warnings.push(`catalog ${JSON.stringify(catalog.name)} sync time could not be saved`);
    }
  }
  return warnings;
}

/** Brings the catalog up to date, then pushes local commits that the remote does not have. */
function healCatalog(git: CatalogGit, catalog: CatalogRegistration): void {
  git.syncRead(catalog.path, catalog.remote);
  if (git.syncStatus(catalog.path, catalog.remote).state === "ahead") git.syncWrite(catalog.path, catalog.remote);
}

/** Wraps the catalog Git port so that each successful push of a write records the sync time. */
export function recordingSyncs(
  git: CatalogGit,
  name: string,
  state: Pick<CatalogSyncState, "markSyncedAt">,
  now: () => number = Date.now,
): CatalogGit {
  return {
    initialize: (path, remote) => git.initialize(path, remote),
    clone: (path, remote) => git.clone(path, remote),
    assertWriteClean: (path, files) => git.assertWriteClean(path, files),
    commit: (path, files, message) => git.commit(path, files, message),
    syncRead: (path, remote) => git.syncRead(path, remote),
    syncStatus: (path, remote) => git.syncStatus(path, remote),
    syncWrite(path, remote) {
      git.syncWrite(path, remote);
      try {
        state.markSyncedAt(name, now());
      } catch {
        // The sync itself worked; only the time is lost, and the next due read records it.
      }
    },
  };
}
