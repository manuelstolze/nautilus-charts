import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

interface SyncStateFile {
  version: 1;
  lastAttemptedAt: Record<string, number>;
  /** The last successful sync. Files from before this field existed lack it. */
  lastSyncedAt: Record<string, number>;
}

function emptyTimestamps(): Record<string, number> {
  return Object.create(null) as Record<string, number>;
}

function emptyState(): SyncStateFile {
  return { version: 1, lastAttemptedAt: emptyTimestamps(), lastSyncedAt: emptyTimestamps() };
}

function checkedTimestamp(timestamp: number): number {
  if (!Number.isSafeInteger(timestamp) || timestamp < 0)
    throw new Error("catalog sync time must be a non-negative integer");
  return timestamp;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Stores per-catalog read-sync attempts outside the catalog repositories. */
export class FileCatalogSyncState {
  readonly path: string;

  constructor(path: string) {
    this.path = resolve(path);
  }

  lastAttemptedAt(name: string): number | null {
    const state = this.load();
    const timestamp = state.lastAttemptedAt[name];
    return typeof timestamp === "number" ? timestamp : null;
  }

  lastSyncedAt(name: string): number | null {
    const timestamp = this.load().lastSyncedAt[name];
    return typeof timestamp === "number" ? timestamp : null;
  }

  markAttemptedAt(name: string, timestamp: number): void {
    const state = this.load();
    state.lastAttemptedAt[name] = checkedTimestamp(timestamp);
    this.save(state);
  }

  markSyncedAt(name: string, timestamp: number): void {
    const state = this.load();
    state.lastSyncedAt[name] = checkedTimestamp(timestamp);
    this.save(state);
  }

  private save(state: SyncStateFile): void {
    mkdirSync(dirname(this.path), { recursive: true });
    const temporaryPath = `${this.path}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporaryPath, `${JSON.stringify(state, null, 2)}\n`, {
        encoding: "utf8",
        flag: "wx",
        mode: 0o600,
      });
      renameSync(temporaryPath, this.path);
    } finally {
      if (existsSync(temporaryPath)) unlinkSync(temporaryPath);
    }
  }

  private load(): SyncStateFile {
    if (!existsSync(this.path)) return emptyState();
    let value: unknown;
    try {
      value = JSON.parse(readFileSync(this.path, "utf8"));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new Error(`cannot read catalog sync state: ${reason}`, { cause: error });
    }
    if (!isRecord(value) || value.version !== 1 || !isRecord(value.lastAttemptedAt)) {
      throw new Error("catalog sync state has an invalid format");
    }
    if (value.lastSyncedAt !== undefined && !isRecord(value.lastSyncedAt)) {
      throw new Error("catalog sync state has an invalid format");
    }
    return {
      version: 1,
      lastAttemptedAt: readTimestamps(value.lastAttemptedAt),
      lastSyncedAt: readTimestamps(value.lastSyncedAt ?? {}),
    };
  }
}

function readTimestamps(source: Record<string, unknown>): Record<string, number> {
  const timestamps = emptyTimestamps();
  for (const [name, timestamp] of Object.entries(source)) {
    if (typeof timestamp !== "number" || !Number.isSafeInteger(timestamp) || timestamp < 0) {
      throw new Error("catalog sync state has an invalid timestamp");
    }
    timestamps[name] = timestamp;
  }
  return timestamps;
}
