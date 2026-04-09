import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import * as fs from "fs/promises";

export function registerCopyFileTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "copy_file",
    {
      title: "Copy File",
      description:
        "Copy a file from source to destination. Destination must not already exist.",
      inputSchema: {
        source: z.string().describe("Path to the source file to copy"),
        destination: z
          .string()
          .describe("Path where the file should be copied to"),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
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
          const stat = await fs.stat(validatedSource);
          if (stat.isDirectory()) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Error: "${args.source}" is a directory, not a file`,
                },
              ],
              isError: true,
            };
          }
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
        }

        await fs.copyFile(validatedSource, validatedDestination);

        return {
          content: [
            {
              type: "text" as const,
              text: `Successfully copied ${args.source} to ${args.destination}`,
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
