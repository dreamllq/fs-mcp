import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import { readFileContent, headFile, tailFile } from "../utils/file-operations.js";

export function registerReadFileTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "read_file",
    {
      title: "Read File",
      description:
        "Read the contents of a file. Optionally specify head or tail to read only the first or last N lines.",
      inputSchema: {
        path: z.string().describe("Path to the file to read"),
        head: z
          .number()
          .optional()
          .describe("Number of lines to read from the beginning"),
        tail: z
          .number()
          .optional()
          .describe("Number of lines to read from the end"),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      try {
        const validatedPath = await validatePath(
          args.path,
          context.allowedDirectories,
        );

        if (args.head !== undefined && args.tail !== undefined) {
          return {
            content: [
              {
                type: "text" as const,
                text: "Error: Cannot specify both head and tail at the same time",
              },
            ],
            isError: true,
          };
        }

        let content: string;

        if (args.head !== undefined) {
          content = await headFile(validatedPath, args.head);
        } else if (args.tail !== undefined) {
          content = await tailFile(validatedPath, args.tail);
        } else {
          content = await readFileContent(validatedPath);
        }

        return {
          content: [{ type: "text" as const, text: content }],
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
