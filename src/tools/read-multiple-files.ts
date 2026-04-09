import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import { readFileContent } from "../utils/file-operations.js";

export function registerReadMultipleFilesTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "read_multiple_files",
    {
      title: "Read Multiple Files",
      description:
        "Read the contents of multiple files simultaneously. Individual failures are included inline.",
      inputSchema: {
        paths: z
          .array(z.string())
          .max(20)
          .describe("Array of file paths to read (max 20)"),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      const paths: string[] = args.paths;

      if (paths.length === 0) {
        return {
          content: [{ type: "text" as const, text: "" }],
        };
      }

      if (paths.length > 20) {
        return {
          content: [
            {
              type: "text" as const,
              text: "Error: Too many paths provided. Maximum is 20.",
            },
          ],
          isError: true,
        };
      }

      const results: string[] = [];

      for (const filePath of paths) {
        try {
          const validatedPath = await validatePath(
            filePath,
            context.allowedDirectories,
          );
          const content = await readFileContent(validatedPath);
          results.push(`--- ${filePath} ---\n${content}`);
        } catch (error: unknown) {
          const message =
            error instanceof Error ? error.message : String(error);
          results.push(`--- ${filePath} ---\nError: ${message}`);
        }
      }

      return {
        content: [{ type: "text" as const, text: results.join("\n") }],
      };
    },
  );
}
