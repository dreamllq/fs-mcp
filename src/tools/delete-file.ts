import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import * as fs from "fs/promises";

export function registerDeleteFileTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "delete_file",
    {
      title: "Delete File",
      description: "Delete a file at the given path.",
      inputSchema: {
        path: z.string().describe("Path to the file to delete"),
      },
      annotations: { destructiveHint: true },
    },
    async (args) => {
      try {
        const validatedPath = await validatePath(
          args.path,
          context.allowedDirectories,
        );

        await fs.unlink(validatedPath);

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
