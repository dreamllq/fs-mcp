import { z } from "zod";
import * as fs from "fs/promises";
import * as path from "path";
import { minimatch } from "minimatch";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";

interface TreeNode {
  name: string;
  type: "file" | "directory";
  children?: TreeNode[];
  /** Indicates that this directory has further children that were not explored due to maxDepth limit */
  _truncated?: boolean;
}

async function buildTree(
  dirPath: string,
  rootPath: string,
  maxDepth: number,
  currentDepth: number,
  excludePatterns: string[],
): Promise<TreeNode[]> {
  const unlimited = maxDepth === -1;
  if (!unlimited && currentDepth >= maxDepth) {
    return [];
  }

  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const nodes: TreeNode[] = [];

  for (const entry of entries) {
    const relativePath = path.relative(rootPath, path.join(dirPath, entry.name));

    const isExcluded = excludePatterns.some(
      (pattern) =>
        minimatch(relativePath, pattern) ||
        minimatch(entry.name, pattern),
    );

    if (isExcluded) {
      continue;
    }

    if (entry.isDirectory()) {
      const childPath = path.join(dirPath, entry.name);
      const atLimit = !unlimited && currentDepth + 1 >= maxDepth;
      if (atLimit) {
        nodes.push({
          name: entry.name,
          type: "directory",
          children: [],
          _truncated: true,
        });
      } else {
        const children = await buildTree(
          childPath,
          rootPath,
          maxDepth,
          currentDepth + 1,
          excludePatterns,
        );
        nodes.push({
          name: entry.name,
          type: "directory",
          children,
        });
      }
    } else if (entry.isFile()) {
      nodes.push({
        name: entry.name,
        type: "file",
      });
    }
  }

  nodes.sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === "directory" ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  return nodes;
}

export function registerDirectoryTreeTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "directory_tree",
    {
      title: "Directory Tree",
      description:
        "Returns a JSON tree structure of the specified directory with optional depth limits and exclude patterns.",
      inputSchema: {
        path: z.string().describe("Path to the directory"),
        maxDepth: z
          .number()
          .optional()
          .default(3)
          .describe("Maximum depth to traverse (default: 3, -1 for unlimited, not recommended to use -1 upfront)"),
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
          args.path,
          context.allowedDirectories,
        );

        const maxDepth = (args.maxDepth as number) ?? 3;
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

        const tree: TreeNode = {
          name: path.basename(validatedPath),
          type: "directory",
          children: await buildTree(
            validatedPath,
            validatedPath,
            maxDepth,
            0,
            excludePatterns,
          ),
        };

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(tree, null, 2),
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
