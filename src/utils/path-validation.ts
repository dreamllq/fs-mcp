import * as fs from "fs/promises";
import * as path from "path";
import { pathsEqual, pathStartsWith } from "../utils/platform.js";

export async function validatePath(
  requestedPath: string,
  allowedDirectories: string[],
): Promise<string> {
  if (!requestedPath || requestedPath.includes("\0")) {
    throw new Error("Invalid path: empty or contains null bytes");
  }

  const resolvedRequested = path.resolve(requestedPath);

  const realAllowedDirs = await Promise.all(
    allowedDirectories.map(async (dir) => {
      try {
        return await fs.realpath(dir);
      } catch {
        return path.resolve(dir);
      }
    }),
  );

  try {
    const realPath = await fs.realpath(resolvedRequested);
    if (isPathWithinAllowed(realPath, realAllowedDirs)) {
      return realPath;
    }
    throw new Error("Access denied: path resolves outside allowed directories");
  } catch (error: unknown) {
    if (
      error instanceof Error &&
      error.message.startsWith("Access denied")
    ) {
      throw error;
    }

    const parts = resolvedRequested.split(path.sep);
    for (let i = parts.length - 1; i >= 1; i--) {
      const ancestor = parts.slice(0, i).join(path.sep);
      try {
        const realAncestor = await fs.realpath(ancestor);
        if (isPathWithinAllowed(realAncestor, realAllowedDirs)) {
          const remainder = parts.slice(i).join(path.sep);
          const fullPath =
            remainder ? realAncestor + path.sep + remainder : realAncestor;
          const normalized = path.normalize(fullPath);

          if (!isPathWithinAllowed(normalized, realAllowedDirs)) {
            throw new Error(
              "Access denied: path resolves outside allowed directories",
            );
          }
          return normalized;
        }
      } catch (innerError: unknown) {
        if (
          innerError instanceof Error &&
          innerError.message.startsWith("Access denied")
        ) {
          throw innerError;
        }
      }
    }

    if (isPathWithinAllowed(resolvedRequested, realAllowedDirs)) {
      return resolvedRequested;
    }

    throw new Error("Access denied: path resolves outside allowed directories");
  }
}

export function isPathWithinAllowed(
  resolvedPath: string,
  allowedDirectories: string[],
): boolean {
  const normalizedPath = path.normalize(resolvedPath);

  for (const dir of allowedDirectories) {
    const normalizedDir = path.normalize(dir);
    const dirWithSep = normalizedDir.endsWith(path.sep)
      ? normalizedDir
      : normalizedDir + path.sep;

    if (
      pathsEqual(normalizedPath, normalizedDir) ||
      pathStartsWith(normalizedPath, dirWithSep)
    ) {
      return true;
    }
  }
  return false;
}
