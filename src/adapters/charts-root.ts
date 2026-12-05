import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { existingRealPath } from "./files.ts";

/** Resolves symbolic links through the nearest existing ancestor; the missing rest is appended as given. */
function realPath(path: string): string {
  const absolute = resolve(path);
  const real = existingRealPath(absolute);
  if (real !== undefined) return real;
  const parent = dirname(absolute);
  if (parent === absolute) return absolute;
  return join(realPath(parent), basename(absolute));
}

/** Whether `path` is `root` or lies inside it, after resolving `..` and symbolic links. */
export function isInsideRoot(root: string, path: string): boolean {
  const fromRoot = relative(realPath(root), realPath(path));
  return fromRoot === "" || (fromRoot !== ".." && !fromRoot.startsWith(`..${sep}`) && !isAbsolute(fromRoot));
}
