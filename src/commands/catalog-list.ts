import type { SyncStatus } from "../domain/catalog.ts";
import type { CatalogGit, CatalogRegistration, CatalogRegistry } from "./ports.ts";

/** How a catalog relates to its remote: the local state, and when it last synced successfully. */
export type CatalogSync = SyncStatus & { last_synced: string | null };
export type ListedCatalog = CatalogRegistration & { sync: CatalogSync };

/**
 * Returns the registered catalogs with their sync state. The state comes from local Git data
 * and `lastSyncedAt`; nothing contacts a remote or reads catalog entries.
 */
export function catalogList(
  registry: Pick<CatalogRegistry, "list">,
  git: Pick<CatalogGit, "syncStatus">,
  lastSyncedAt: (name: string) => number | null,
): ListedCatalog[] {
  return registry.list().map((catalog) => {
    const synced = lastSyncedAt(catalog.name);
    const last_synced = synced === null ? null : new Date(synced).toISOString();
    return { ...catalog, sync: { ...git.syncStatus(catalog.path, catalog.remote), last_synced } };
  });
}
