import { z } from "zod";
import * as fsp from "fs/promises";
import * as fs from "fs";
import * as path from "path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import { isWindows } from "../utils/platform.js";

export function registerGetFileInfoTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "get_file_info",
    {
      title: "Get File Info",
      description:
        "Get detailed metadata about a file or directory including size, creation time, modification time, permissions, and type.",
      inputSchema: {
        path: z.string().describe("Path to the file or directory"),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      try {
        const validatedPath = await validatePath(
          args.path,
          context.allowedDirectories,
        );

        const stat = await fsp.stat(validatedPath);
        const resolvedRequested = path.resolve(args.path);
        let lstat: fs.Stats;
        try {
          lstat = await fsp.lstat(resolvedRequested);
        } catch {
          lstat = stat;
        }

        let type: string;
        if (lstat.isSymbolicLink()) {
          type = "symlink";
        } else if (stat.isDirectory()) {
          type = "directory";
        } else {
          type = "file";
        }

        const permissions = isWindows ? "Windows ACL" : (stat.mode & 0o777).toString(8);

        const lines: string[] = [
          `Path: ${validatedPath}`,
          `Type: ${type}`,
          `Size: ${stat.size} bytes`,
          `Created: ${stat.birthtime.toISOString()}`,
          `Modified: ${stat.mtime.toISOString()}`,
          `Permissions: ${permissions}`,
        ];

        if (lstat.isSymbolicLink()) {
          try {
            const target = await fsp.readlink(resolvedRequested);
            lines.push(`Symlink target: ${target}`);
          } catch {
            // ignore if readlink fails
          }
        }

        return {
          content: [{ type: "text" as const, text: lines.join("\n") }],
        };
      } catch (error: unknown) {
        const message =
          error instanceof Error ? error.message : String(error);
        return {
          content: [{ type: "text" as const, text: `Error: ${message}` }],
          isError: true,
        };
      }
    },
  );
}
