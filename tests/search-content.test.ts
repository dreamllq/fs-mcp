import { describe, it, expect, afterAll, beforeAll } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerSearchContentTool } from "../src/tools/search-content.js";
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
  } as unknown as Parameters<typeof registerSearchContentTool>[0];
}

let tmpDir: string;
let context: FileServerContext;

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "search-content-test-"));
  context = { allowedDirectories: [tmpDir] };

  await fs.writeFile(
    path.join(tmpDir, "hello.txt"),
    "Hello World\nhello again\nGoodbye world\n",
    "utf-8",
  );

  const sub = path.join(tmpDir, "src");
  await fs.mkdir(sub, { recursive: true });
  await fs.writeFile(
    path.join(sub, "app.ts"),
    'const x = "hello";\nfunction greet() {\n  return "Hello World";\n}\n',
    "utf-8",
  );
  await fs.writeFile(
    path.join(sub, "util.js"),
    "const util = true;\nmodule.exports = util;\n",
    "utf-8",
  );

  await fs.mkdir(path.join(tmpDir, "node_modules"), { recursive: true });
  await fs.writeFile(
    path.join(tmpDir, "node_modules", "dep.js"),
    "should be excluded\n",
    "utf-8",
  );

  // Binary file (contains null bytes)
  const binaryBuf = Buffer.alloc(100);
  binaryBuf[10] = 0;
  await fs.writeFile(path.join(tmpDir, "image.bin"), binaryBuf);
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("registerSearchContentTool", () => {
  it("finds matching lines with line numbers", async () => {
    const server = createMockServer();
    registerSearchContentTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      pattern: "Hello",
    })) as { content: Array<{ type: string; text: string }> };

    expect(result.content[0].type).toBe("text");
    const lines = result.content[0].text.split("\n").filter(Boolean);
    expect(lines.length).toBeGreaterThanOrEqual(2);
    expect(lines.some((l) => l.includes("hello.txt:1:"))).toBe(true);
    expect(lines.some((l) => l.includes("src") && l.includes("app.ts"))).toBe(true);
  });

  it("performs case-insensitive search", async () => {
    const server = createMockServer();
    registerSearchContentTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      pattern: "hello",
      caseInsensitive: true,
    })) as { content: Array<{ type: string; text: string }> };

    const lines = result.content[0].text.split("\n").filter(Boolean);
    expect(lines.length).toBeGreaterThanOrEqual(3);
    expect(lines.some((l) => l.includes("hello.txt:1:") && l.includes("Hello"))).toBe(true);
    expect(lines.some((l) => l.includes("hello.txt:2:") && l.includes("hello"))).toBe(true);
  });

  it("filters files with include patterns", async () => {
    const server = createMockServer();
    registerSearchContentTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      pattern: "const",
      includePatterns: ["**/*.ts"],
    })) as { content: Array<{ type: string; text: string }> };

    const lines = result.content[0].text.split("\n").filter(Boolean);
    expect(lines.length).toBe(1);
    expect(lines[0]).toContain("app.ts");
    expect(lines.every((l) => !l.includes("util.js"))).toBe(true);
  });

  it("excludes matching files and directories", async () => {
    const server = createMockServer();
    registerSearchContentTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      pattern: "should be excluded",
      excludePatterns: ["node_modules/**"],
    })) as { content: Array<{ type: string; text: string }> };

    const lines = result.content[0].text.split("\n").filter(Boolean);
    expect(lines.every((l) => !l.includes("node_modules"))).toBe(true);
  });

  it("skips binary files without crashing", async () => {
    const server = createMockServer();
    registerSearchContentTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      pattern: ".*",
    })) as { content: Array<{ type: string; text: string }> };

    expect(result.content[0].text).not.toContain("image.bin");
    expect(result).not.toHaveProperty("isError");
  });

  it("denies access for path outside sandbox", async () => {
    const server = createMockServer();
    registerSearchContentTool(server, context);

    const result = (await capturedCallback!({
      path: "/etc",
      pattern: "root",
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("returns error for non-existent directory", async () => {
    const server = createMockServer();
    registerSearchContentTool(server, context);

    const result = (await capturedCallback!({
      path: path.join(tmpDir, "nope"),
      pattern: "test",
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error:");
  });
});
