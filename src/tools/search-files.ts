import { z } from "zod";
import * as fs from "fs/promises";
import * as path from "path";
import { minimatch } from "minimatch";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";

async function walkDir(
  dir: string,
  basePath: string,
  pattern: string,
  excludePatterns: string[],
): Promise<string[]> {
  const results: string[] = [];
  const entries = await fs.readdir(dir, { withFileTypes: true });

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    const relativePath = path.relative(basePath, fullPath);

    const isExcluded = excludePatterns.some(
      (p) => minimatch(relativePath, p) || minimatch(entry.name, p),
    );

    if (isExcluded) {
      continue;
    }

    if (entry.isFile()) {
      if (minimatch(relativePath, pattern) || minimatch(entry.name, pattern)) {
        results.push(fullPath);
      }
    } else if (entry.isDirectory()) {
      const childResults = await walkDir(
        fullPath,
        basePath,
        pattern,
        excludePatterns,
      );
      results.push(...childResults);
    }
  }

  return results;
}

export function registerSearchFilesTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "search_files",
    {
      title: "Search Files",
      description:
        "Recursively search for files matching a glob pattern, with optional exclude patterns.",
      inputSchema: {
        path: z.string().describe("Directory to search in"),
        pattern: z
          .string()
          .describe("Glob pattern to match files against (e.g. *.txt, **/*.ts)"),
        excludePatterns: z
          .array(z.string())
          .optional()
          .describe("Glob patterns to exclude (matched against relative paths)"),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      try {
        const validatedPath = await validatePath(
          args.path as string,
          context.allowedDirectories,
        );

        const pattern = args.pattern as string;
        const excludePatterns = (args.excludePatterns as string[]) ?? [];

        const stat = await fs.stat(validatedPath);
        if (!stat.isDirectory()) {
          return {
            content: [
              {
                type: "text" as const,
                text: `Error: ${args.path} is not a directory`,
              },
            ],
            isError: true,
          };
        }

        const matches = await walkDir(
          validatedPath,
          validatedPath,
          pattern,
          excludePatterns,
        );

        return {
          content: [
            {
              type: "text" as const,
              text: matches.join("\n"),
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
