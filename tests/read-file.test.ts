import { describe, it, expect, afterAll, beforeAll } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerReadFileTool } from "../src/tools/read-file.js";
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
  } as unknown as Parameters<typeof registerReadFileTool>[0];
}

let tmpDir: string;
let context: FileServerContext;

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "read-file-test-"));
  context = { allowedDirectories: [tmpDir] };
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("registerReadFileTool", () => {
  it("reads file content (happy path)", async () => {
    const filePath = path.join(tmpDir, "hello.txt");
    await fs.writeFile(filePath, "Hello, World!", "utf-8");

    const server = createMockServer();
    registerReadFileTool(server, context);

    const result = (await capturedCallback!({ path: filePath })) as {
      content: Array<{ type: string; text: string }>;
    };
    expect(result.content[0].type).toBe("text");
    expect(result.content[0].text).toBe("Hello, World!");
    expect(result).not.toHaveProperty("isError");
  });

  it("reads file with head option", async () => {
    const filePath = path.join(tmpDir, "head.txt");
    await fs.writeFile(filePath, "line1\nline2\nline3\nline4\nline5", "utf-8");

    const server = createMockServer();
    registerReadFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      head: 2,
    })) as { content: Array<{ type: string; text: string }> };
    expect(result.content[0].text).toBe("line1\nline2");
  });

  it("reads file with tail option", async () => {
    const filePath = path.join(tmpDir, "tail.txt");
    await fs.writeFile(filePath, "line1\nline2\nline3\nline4\nline5", "utf-8");

    const server = createMockServer();
    registerReadFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      tail: 2,
    })) as { content: Array<{ type: string; text: string }> };
    expect(result.content[0].text).toBe("line4\nline5");
  });

  it("returns error when both head and tail are specified", async () => {
    const filePath = path.join(tmpDir, "both.txt");
    await fs.writeFile(filePath, "content", "utf-8");

    const server = createMockServer();
    registerReadFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      head: 2,
      tail: 2,
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain(
      "Cannot specify both head and tail",
    );
  });

  it("returns error for path outside sandbox", async () => {
    const server = createMockServer();
    registerReadFileTool(server, context);

    const result = (await capturedCallback!({
      path: "/etc/passwd",
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("returns error for non-existent file", async () => {
    const filePath = path.join(tmpDir, "nope.txt");

    const server = createMockServer();
    registerReadFileTool(server, context);

    const result = (await capturedCallback!({ path: filePath })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error:");
  });

  it("reads empty file", async () => {
    const filePath = path.join(tmpDir, "empty.txt");
    await fs.writeFile(filePath, "", "utf-8");

    const server = createMockServer();
    registerReadFileTool(server, context);

    const result = (await capturedCallback!({ path: filePath })) as {
      content: Array<{ type: string; text: string }>;
    };
    expect(result.content[0].text).toBe("");
    expect(result).not.toHaveProperty("isError");
  });

  it("reads file with Unicode content", async () => {
    const filePath = path.join(tmpDir, "unicode.txt");
    const unicode = "你好世界 🌍 こんにちは café";
    await fs.writeFile(filePath, unicode, "utf-8");

    const server = createMockServer();
    registerReadFileTool(server, context);

    const result = (await capturedCallback!({ path: filePath })) as {
      content: Array<{ type: string; text: string }>;
    };
    expect(result.content[0].text).toBe(unicode);
  });
});
