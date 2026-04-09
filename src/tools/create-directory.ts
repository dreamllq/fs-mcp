import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import * as fs from "fs/promises";

export function registerCreateDirectoryTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "create_directory",
    {
      title: "Create Directory",
      description:
        "Create a directory at the specified path. Supports recursive creation of parent directories.",
      inputSchema: {
        path: z.string().describe("Path to the directory to create"),
        recursive: z
          .boolean()
          .optional()
          .default(true)
          .describe(
            "If true, create parent directories as needed. If false, parent must exist.",
          ),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (args) => {
      try {
        const validatedPath = await validatePath(
          args.path,
          context.allowedDirectories,
        );

        const recursive = args.recursive ?? true;
        await fs.mkdir(validatedPath, { recursive });

        return {
          content: [
            {
              type: "text" as const,
              text: `Successfully created directory ${args.path}`,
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
