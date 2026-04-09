import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import * as fs from "fs/promises";

export function registerDeleteDirectoryTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "delete_directory",
    {
      title: "Delete Directory",
      description:
        "Delete a directory. If recursive is false (default), the directory must be empty.",
      inputSchema: {
        path: z.string().describe("Path to the directory to delete"),
        recursive: z
          .boolean()
          .optional()
          .default(false)
          .describe(
            "If true, recursively delete directory and all contents. If false, directory must be empty.",
          ),
      },
      annotations: { destructiveHint: true },
    },
    async (args) => {
      try {
        const validatedPath = await validatePath(
          args.path,
          context.allowedDirectories,
        );

        if (args.recursive) {
          await fs.rm(validatedPath, { recursive: true });
        } else {
          await fs.rmdir(validatedPath);
        }

        return {
          content: [
            {
              type: "text" as const,
              text: `Successfully deleted ${args.path}`,
            },
          ],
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
