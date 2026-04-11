import * as os from "os";

export const isWindows: boolean = os.platform() === "win32";
export const isMac: boolean = os.platform() === "darwin";

/** Linux = case-sensitive; Windows & macOS = case-insensitive. */
export const isCaseSensitive: boolean = !isWindows && !isMac;

/**
 * Compare two paths respecting platform case sensitivity:
 * case-insensitive on Windows/macOS, case-sensitive on Linux.
 */
export function pathsEqual(a: string, b: string): boolean {
  if (isCaseSensitive) {
    return a === b;
  }
  return a.toLowerCase() === b.toLowerCase();
}

/**
 * Check if `childPath` starts with `parentPath`, respecting platform
 * case sensitivity. Both paths MUST be pre-normalized.
 */
export function pathStartsWith(childPath: string, parentPath: string): boolean {
  if (isCaseSensitive) {
    return childPath.startsWith(parentPath);
  }
  return childPath.toLowerCase().startsWith(parentPath.toLowerCase());
}
