import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import { readBinaryFileContent } from "../utils/file-operations.js";

export function registerReadBinaryFileTool(server: McpServer, context: FileServerContext): void {
  server.registerTool(
    "read_binary_file",
    {
      title: "Read Binary File",
      description: "Read a binary file and return its content as base64.",
      inputSchema: {
        path: z.string().describe("Path to the binary file"),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      try {
        const validPath = await validatePath(args.path, context.allowedDirectories);
        const result = await readBinaryFileContent(validPath);

        if (result.mimeType.startsWith("image/")) {
          return {
            content: [
              {
                type: "image" as const,
                data: result.data,
                mimeType: result.mimeType,
              },
            ],
          };
        }

        if (result.mimeType.startsWith("audio/")) {
          return {
            content: [
              {
                type: "audio" as const,
                data: result.data,
                mimeType: result.mimeType,
              },
            ],
          };
        }

        return {
          content: [
            {
              type: "resource" as const,
              resource: {
                uri: `file://${validPath}`,
                mimeType: result.mimeType,
                blob: result.data,
              },
            },
          ],
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: "text" as const, text: `Error: ${message}` }],
          isError: true,
        };
      }
    },
  );
}
