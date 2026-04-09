import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import * as fs from "fs/promises";

export function registerMoveFileTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "move_file",
    {
      title: "Move File",
      description:
        "Move a file from source to destination. Destination must not already exist.",
      inputSchema: {
        source: z.string().describe("Path to the source file to move"),
        destination: z
          .string()
          .describe("Path where the file should be moved to"),
      },
      annotations: { destructiveHint: true, idempotentHint: false },
    },
    async (args) => {
      try {
        const validatedSource = await validatePath(
          args.source,
          context.allowedDirectories,
        );
        const validatedDestination = await validatePath(
          args.destination,
          context.allowedDirectories,
        );

        try {
          await fs.stat(validatedSource);
        } catch {
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: Source file does not exist: ${args.source}`,
              },
            ],
            isError: true,
          };
        }

        try {
          await fs.stat(validatedDestination);
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: Destination already exists: ${args.destination}`,
              },
            ],
            isError: true,
          };
        } catch {
          // Destination doesn't exist — proceed
        }

        await fs.rename(validatedSource, validatedDestination);

        return {
          content: [
            {
              type: "text" as const,
              text: `Successfully moved ${args.source} to ${args.destination}`,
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
