import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerDeleteDirectoryTool } from "../src/tools/delete-directory.js";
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
  registerDeleteDirectoryTool(server, context);
  await server.connect(new FakeTransport());

  const result = await (server as any)._registeredTools["delete_directory"]
    .handler(args);
  return result;
}

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "delete-dir-test-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("delete_directory tool", () => {
  it("deletes an empty directory", async () => {
    const dirPath = path.join(tmpDir, "empty-dir");
    await fs.mkdir(dirPath);

    const result = await callTool([tmpDir], { path: dirPath });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe(`Successfully deleted ${dirPath}`);
    await expect(fs.stat(dirPath)).rejects.toThrow();
  });

  it("errors when deleting non-empty directory with recursive=false", async () => {
    const dirPath = path.join(tmpDir, "nonempty-dir");
    await fs.mkdir(dirPath);
    await fs.writeFile(path.join(dirPath, "file.txt"), "content");

    const result = await callTool([tmpDir], { path: dirPath, recursive: false });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error:");
    await expect(fs.stat(dirPath)).resolves.toBeDefined();
  });

  it("deletes non-empty directory with recursive=true", async () => {
    const dirPath = path.join(tmpDir, "recursive-dir");
    await fs.mkdir(dirPath);
    await fs.writeFile(path.join(dirPath, "file.txt"), "content");
    await fs.mkdir(path.join(dirPath, "subdir"));
    await fs.writeFile(path.join(dirPath, "subdir", "nested.txt"), "nested");

    const result = await callTool([tmpDir], { path: dirPath, recursive: true });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe(`Successfully deleted ${dirPath}`);
    await expect(fs.stat(dirPath)).rejects.toThrow();
  });

  it("errors when deleting non-existent directory", async () => {
    const dirPath = path.join(tmpDir, "no-such-dir");

    const result = await callTool([tmpDir], { path: dirPath });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error:");
  });

  it("errors when deleting outside sandbox", async () => {
    const outsideDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "outside-sandbox-"),
    );
    try {
      const result = await callTool([tmpDir], { path: outsideDir });

      expect(result.isError).toBe(true);
      expect(result.content[0].text).toContain("Access denied");
    } finally {
      await fs.rm(outsideDir, { recursive: true, force: true });
    }
  });
});
