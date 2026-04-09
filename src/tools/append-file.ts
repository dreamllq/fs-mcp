import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import { appendFileContent } from "../utils/file-operations.js";

export function registerAppendFileTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "append_file",
    {
      title: "Append to File",
      description:
        "Append content to a file. Creates the file if it doesn't exist.",
      inputSchema: {
        path: z.string().describe("Path to the file to append to"),
        content: z.string().describe("Content to append"),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    async (args) => {
      try {
        const validatedPath = await validatePath(
          args.path,
          context.allowedDirectories,
        );
        await appendFileContent(validatedPath, args.content);
        return {
          content: [
            {
              type: "text" as const,
              text: `Successfully appended to ${args.path}`,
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
