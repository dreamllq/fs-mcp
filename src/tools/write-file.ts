import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import { writeFileContent } from "../utils/file-operations.js";
import * as fs from "fs/promises";
import * as path from "path";

export function registerWriteFileTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "write_file",
    {
      title: "Write File",
      description:
        "Write content to a file. Uses atomic write (temp + rename) to prevent corruption. Parent directory must exist.",
      inputSchema: {
        path: z.string().describe("Path to the file to write"),
        content: z.string().describe("Content to write to the file"),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async (args) => {
      try {
        const validatedPath = await validatePath(
          args.path,
          context.allowedDirectories,
        );

        // Check if path is an existing directory
        try {
          const stat = await fs.stat(validatedPath);
          if (stat.isDirectory()) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Error: "${args.path}" is a directory, not a file`,
                },
              ],
              isError: true,
            };
          }
        } catch {
          // Path doesn't exist yet — that's fine, we'll create it
        }

        // Check parent directory exists (do NOT auto-create)
        const parentDir = path.dirname(validatedPath);
        try {
          const parentStat = await fs.stat(parentDir);
          if (!parentStat.isDirectory()) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Error: Parent directory does not exist: ${parentDir}`,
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
                text: `Error: Parent directory does not exist: ${parentDir}`,
              },
            ],
            isError: true,
          };
        }

        // Atomic write via temp + rename
        await writeFileContent(validatedPath, args.content);

        return {
          content: [
            {
              type: "text" as const,
              text: `Successfully wrote to ${args.path}`,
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
