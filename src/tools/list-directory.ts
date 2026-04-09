import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import * as fs from "fs/promises";

export function registerListDirectoryTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "list_directory",
    {
      title: "List Directory",
      description: "List the contents of a directory with [FILE] and [DIR] prefixes.",
      inputSchema: {
        path: z.string().describe("Path to the directory to list"),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      try {
        const validatedPath = await validatePath(
          args.path,
          context.allowedDirectories,
        );

        const entries = await fs.readdir(validatedPath, { withFileTypes: true });
        const formatted = entries
          .map((entry) =>
            entry.isDirectory()
              ? `[DIR] ${entry.name}`
              : `[FILE] ${entry.name}`,
          )
          .join("\n");

        return {
          content: [{ type: "text" as const, text: formatted }],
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
