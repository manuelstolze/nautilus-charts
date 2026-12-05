import { realpathSync } from "node:fs";

/**
 * Whether an error from a file-system call means the file or folder is missing (`ENOENT`).
 * Anything else, such as `EACCES`, `EISDIR`, or `ENOTDIR`, is not.
 */
export function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "ENOENT";
}

/** The real path of `path`, or `undefined` when it is missing; any other failure is rethrown. */
export function existingRealPath(path: string): string | undefined {
  try {
    return realpathSync(path);
  } catch (error) {
    if (isMissingFile(error)) return undefined;
    throw error;
  }
}
