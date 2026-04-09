import { describe, it, expect, afterAll, beforeAll } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerSearchFilesTool } from "../src/tools/search-files.js";
import type { FileServerContext } from "../src/types.js";

type ToolCallback = (args: Record<string, unknown>) => Promise<unknown>;

let capturedCallback: ToolCallback | null = null;

function createMockServer() {
  capturedCallback = null;
  return {
    registerTool(
      _name: string,
      _config: unknown,
      cb: ToolCallback,
    ) {
      capturedCallback = cb;
    },
  } as unknown as Parameters<typeof registerSearchFilesTool>[0];
}

let tmpDir: string;
let context: FileServerContext;

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "search-files-test-"));
  context = { allowedDirectories: [tmpDir] };

  await fs.writeFile(path.join(tmpDir, "a.txt"), "hello", "utf-8");
  await fs.writeFile(path.join(tmpDir, "b.md"), "world", "utf-8");
  const sub = path.join(tmpDir, "sub");
  await fs.mkdir(sub, { recursive: true });
  await fs.writeFile(path.join(sub, "c.ts"), "c", "utf-8");
  await fs.writeFile(path.join(sub, "d.txt"), "d", "utf-8");
  const deep = path.join(sub, "deep");
  await fs.mkdir(deep, { recursive: true });
  await fs.writeFile(path.join(deep, "e.ts"), "e", "utf-8");
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("registerSearchFilesTool", () => {
  it("searches with simple pattern (*.txt)", async () => {
    const server = createMockServer();
    registerSearchFilesTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      pattern: "*.txt",
    })) as { content: Array<{ type: string; text: string }> };

    expect(result.content[0].type).toBe("text");
    const lines = result.content[0].text.split("\n").filter(Boolean);
    expect(lines.length).toBe(2);
    expect(lines.some((l) => l.endsWith("a.txt"))).toBe(true);
    expect(lines.some((l) => l.endsWith(path.join("sub", "d.txt")))).toBe(true);
    expect(lines.some((l) => l.endsWith("b.md"))).toBe(false);
  });

  it("searches with nested pattern (**/*.ts)", async () => {
    const server = createMockServer();
    registerSearchFilesTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      pattern: "**/*.ts",
    })) as { content: Array<{ type: string; text: string }> };

    expect(result.content[0].type).toBe("text");
    const lines = result.content[0].text.split("\n").filter(Boolean);
    expect(lines.length).toBe(2);
    expect(lines.some((l) => l.endsWith(path.join("sub", "c.ts")))).toBe(true);
    expect(
      lines.some((l) => l.endsWith(path.join("sub", "deep", "e.ts"))),
    ).toBe(true);
  });

  it("applies exclude patterns", async () => {
    const server = createMockServer();
    registerSearchFilesTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      pattern: "**/*",
      excludePatterns: ["**/*.ts", "**/*.md"],
    })) as { content: Array<{ type: string; text: string }> };

    const lines = result.content[0].text.split("\n").filter(Boolean);
    for (const line of lines) {
      expect(line).not.toMatch(/\.ts$/);
      expect(line).not.toMatch(/\.md$/);
    }
    expect(lines.some((l) => l.endsWith("a.txt"))).toBe(true);
    expect(lines.some((l) => l.endsWith(path.join("sub", "d.txt")))).toBe(true);
  });

  it("returns empty results for empty directory", async () => {
    const emptyDir = path.join(tmpDir, "empty");
    await fs.mkdir(emptyDir);

    const server = createMockServer();
    registerSearchFilesTool(server, context);

    const result = (await capturedCallback!({
      path: emptyDir,
      pattern: "*",
    })) as { content: Array<{ type: string; text: string }> };

    expect(result.content[0].text).toBe("");
    expect(result).not.toHaveProperty("isError");
  });

  it("returns error for path outside sandbox", async () => {
    const server = createMockServer();
    registerSearchFilesTool(server, context);

    const result = (await capturedCallback!({
      path: "/etc",
      pattern: "*",
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("returns error for non-existent directory", async () => {
    const server = createMockServer();
    registerSearchFilesTool(server, context);

    const result = (await capturedCallback!({
      path: path.join(tmpDir, "nope"),
      pattern: "*",
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error:");
  });
});
