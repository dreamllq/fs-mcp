import { z } from "zod";
import * as fs from "fs/promises";
import * as fsSync from "fs";
import * as path from "path";
import { minimatch } from "minimatch";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";
import { validatePath } from "../utils/path-validation.js";

const BINARY_CHECK_SIZE = 8192;

function isBinary(buffer: Buffer): boolean {
  for (let i = 0; i < buffer.length; i++) {
    if (buffer[i] === 0) return true;
  }
  return false;
}

function matchesGlobs(filePath: string, basePath: string, patterns: string[]): boolean {
  if (patterns.length === 0) return false;
  const relativePath = path.relative(basePath, filePath);
  return patterns.some(
    (p) => minimatch(relativePath, p) || minimatch(path.basename(filePath), p),
  );
}

interface SearchResult {
  file: string;
  line: number;
  content: string;
}

async function searchInFile(
  filePath: string,
  basePath: string,
  regex: RegExp,
  includePatterns: string[],
  excludePatterns: string[],
): Promise<SearchResult[]> {
  const relativePath = path.relative(basePath, filePath);

  if (excludePatterns.length > 0 && matchesGlobs(filePath, basePath, excludePatterns)) {
    return [];
  }

  if (includePatterns.length > 0 && !matchesGlobs(filePath, basePath, includePatterns)) {
    return [];
  }

  let handle: fs.FileHandle;
  try {
    handle = await fs.open(filePath, "r");
  } catch {
    return [];
  }

  try {
    const header = Buffer.alloc(BINARY_CHECK_SIZE);
    const { bytesRead } = await handle.read(header, 0, BINARY_CHECK_SIZE, 0);
    if (isBinary(header.subarray(0, bytesRead))) {
      return [];
    }

    const results: SearchResult[] = [];
    const content = await fs.readFile(filePath, "utf-8");
    const lines = content.split("\n");

    for (let i = 0; i < lines.length; i++) {
      if (regex.test(lines[i])) {
        results.push({ file: relativePath, line: i + 1, content: lines[i] });
      }
      regex.lastIndex = 0;
    }

    return results;
  } finally {
    await handle.close();
  }
}

async function walkAndSearch(
  dir: string,
  basePath: string,
  regex: RegExp,
  includePatterns: string[],
  excludePatterns: string[],
): Promise<SearchResult[]> {
  const results: SearchResult[] = [];
  let entries: fsSync.Dirent[];

  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return results;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);

    if (excludePatterns.length > 0 && matchesGlobs(fullPath, basePath, excludePatterns)) {
      continue;
    }

    if (entry.isDirectory()) {
      const childResults = await walkAndSearch(
        fullPath,
        basePath,
        regex,
        includePatterns,
        excludePatterns,
      );
      results.push(...childResults);
    } else if (entry.isFile()) {
      const fileResults = await searchInFile(
        fullPath,
        basePath,
        regex,
        includePatterns,
        excludePatterns,
      );
      results.push(...fileResults);
    }
  }

  return results;
}

export function registerSearchContentTool(
  server: McpServer,
  context: FileServerContext,
): void {
  server.registerTool(
    "search_content",
    {
      title: "Search Content",
      description:
        "Recursively search file contents using a regex pattern. Returns matching lines with file path, line number, and content.",
      inputSchema: {
        path: z.string().describe("Root directory to search"),
        pattern: z
          .string()
          .describe("Regex pattern to match against file contents"),
        includePatterns: z
          .array(z.string())
          .optional()
          .describe("Glob patterns for files to include (e.g. [\"*.ts\", \"*.js\"])"),
        excludePatterns: z
          .array(z.string())
          .optional()
          .describe("Glob patterns for files/directories to exclude"),
        caseInsensitive: z
          .boolean()
          .optional()
          .default(false)
          .describe("Case-insensitive matching"),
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
        const includePatterns = (args.includePatterns as string[]) ?? [];
        const excludePatterns = (args.excludePatterns as string[]) ?? [];
        const caseInsensitive = (args.caseInsensitive as boolean) ?? false;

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

        const flags = caseInsensitive ? "gi" : "g";
        const regex = new RegExp(pattern, flags);

        const results = await walkAndSearch(
          validatedPath,
          validatedPath,
          regex,
          includePatterns,
          excludePatterns,
        );

        const text = results
          .map((r) => `${r.file}:${r.line}:${r.content}`)
          .join("\n");

        return {
          content: [{ type: "text" as const, text }],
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
