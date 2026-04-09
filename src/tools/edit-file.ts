import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";
import { readFileContent, writeFileContent } from "../utils/file-operations.js";
import { createTwoFilesPatch } from "diff";

export function registerEditFileTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "edit_file",
    {
      title: "Edit File",
      description:
        "Make line-based edits to a file. Each edit replaces literal oldText with newText. Supports dryRun mode.",
      inputSchema: {
        path: z.string().describe("Path to the file to edit"),
        edits: z
          .array(
            z.object({
              oldText: z.string().describe("Literal text to find"),
              newText: z.string().describe("Text to replace with"),
            }),
          )
          .describe("Array of edit operations"),
        dryRun: z
          .boolean()
          .optional()
          .default(false)
          .describe("If true, return diff without writing"),
      },
      annotations: { destructiveHint: true },
    },
    async (args) => {
      try {
        const validatedPath = await validatePath(
          args.path,
          context.allowedDirectories,
        );

        const edits = args.edits as Array<{
          oldText: string;
          newText: string;
        }>;
        const dryRun = args.dryRun === true;

        const originalContent = await readFileContent(validatedPath);

        let content = originalContent.replace(/\r\n/g, "\n");
        const normalizedOriginal = content;

        for (let i = 0; i < edits.length; i++) {
          const edit = edits[i];

          if (edit.oldText === "") {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Error: Edit ${i + 1}: oldText must not be empty`,
                },
              ],
              isError: true,
            };
          }

          const normalizedOld = edit.oldText.replace(/\r\n/g, "\n");
          const normalizedNew = edit.newText.replace(/\r\n/g, "\n");

          let count = 0;
          let pos = 0;
          while ((pos = content.indexOf(normalizedOld, pos)) !== -1) {
            count++;
            pos += normalizedOld.length;
          }

          if (count === 0) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Error: Edit ${i + 1}: oldText not found in file. Searched for:\n${normalizedOld}`,
                },
              ],
              isError: true,
            };
          }

          if (count > 1) {
            return {
              content: [
                {
                  type: "text" as const,
                  text: `Error: Edit ${i + 1}: oldText found ${count} times in file (ambiguous). Searched for:\n${normalizedOld}`,
                },
              ],
              isError: true,
            };
          }

          content = content.replace(normalizedOld, normalizedNew);
        }

        const fileName = validatedPath.split("/").pop() || validatedPath;
        const diff = createTwoFilesPatch(
          fileName,
          fileName,
          normalizedOriginal,
          content,
        );

        if (dryRun) {
          return {
            content: [{ type: "text" as const, text: diff }],
          };
        }

        await writeFileContent(validatedPath, content);

        return {
          content: [{ type: "text" as const, text: diff }],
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
