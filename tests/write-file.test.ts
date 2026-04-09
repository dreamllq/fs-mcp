import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerWriteFileTool } from "../src/tools/write-file.js";
import { FileServerContext } from "../src/types.js";

class FakeTransport implements Transport {
  onclose?: () => void;
  onerror?: (error: Error) => void;
  onmessage?: (message: JSONRPCMessage) => void;
  sessionId?: string;

  async start(): Promise<void> {}
  async close(): Promise<void> {}
  async send(): Promise<void> {}
}

async function callTool(
  allowedDirs: string[],
  args: Record<string, unknown>,
): Promise<{ content: { type: string; text: string }[]; isError?: boolean }> {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  const context: FileServerContext = { allowedDirectories: allowedDirs };
  registerWriteFileTool(server, context);
  await server.connect(new FakeTransport());

  const result = await (server as any)._registeredTools["write_file"].handler(
    args,
  );
  return result;
}

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "write-file-test-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("write_file tool", () => {
  it("creates a new file with correct content", async () => {
    const filePath = path.join(tmpDir, "new.txt");
    const result = await callTool([tmpDir], { path: filePath, content: "hello world" });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe(`Successfully wrote to ${filePath}`);
    const written = await fs.readFile(filePath, "utf-8");
    expect(written).toBe("hello world");
  });

  it("overwrites existing file atomically", async () => {
    const filePath = path.join(tmpDir, "overwrite.txt");
    await fs.writeFile(filePath, "old content", "utf-8");

    const result = await callTool([tmpDir], { path: filePath, content: "new content" });

    expect(result.isError).toBeUndefined();
    const written = await fs.readFile(filePath, "utf-8");
    expect(written).toBe("new content");
  });

  it("errors when parent directory does not exist", async () => {
    const filePath = path.join(tmpDir, "nonexistent", "dir", "file.txt");
    const result = await callTool([tmpDir], { path: filePath, content: "test" });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Parent directory does not exist");
  });

  it("errors when path is a directory", async () => {
    const dirPath = path.join(tmpDir, "subdir");
    await fs.mkdir(dirPath);

    const result = await callTool([tmpDir], { path: dirPath, content: "test" });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("is a directory");
  });

  it("errors when writing outside sandbox", async () => {
    const filePath = path.join(os.tmpdir(), "outside-sandbox.txt");
    const result = await callTool([tmpDir], { path: filePath, content: "escape" });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("handles Unicode content correctly", async () => {
    const filePath = path.join(tmpDir, "unicode.txt");
    const unicode = "你好世界 🌍 こんにちは éàü";

    const result = await callTool([tmpDir], { path: filePath, content: unicode });

    expect(result.isError).toBeUndefined();
    const written = await fs.readFile(filePath, "utf-8");
    expect(written).toBe(unicode);
  });

  it("verifies atomic write — no temp file left behind", async () => {
    const filePath = path.join(tmpDir, "atomic.txt");
    await callTool([tmpDir], { path: filePath, content: "atomic test" });

    const entries = await fs.readdir(tmpDir);
    const tmpFiles = entries.filter((e) => e.startsWith(".tmp-"));
    expect(tmpFiles).toHaveLength(0);

    const written = await fs.readFile(filePath, "utf-8");
    expect(written).toBe("atomic test");
  });
});
