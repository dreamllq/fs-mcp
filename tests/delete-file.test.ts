import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerDeleteFileTool } from "../src/tools/delete-file.js";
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
  registerDeleteFileTool(server, context);
  await server.connect(new FakeTransport());

  const result = await (server as any)._registeredTools["delete_file"].handler(
    args,
  );
  return result;
}

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "delete-file-test-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("delete_file tool", () => {
  it("deletes an existing file", async () => {
    const filePath = path.join(tmpDir, "to-delete.txt");
    await fs.writeFile(filePath, "hello", "utf-8");

    const result = await callTool([tmpDir], { path: filePath });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe(`Successfully deleted ${filePath}`);
    await expect(fs.access(filePath)).rejects.toThrow();
  });

  it("errors when deleting a non-existent file", async () => {
    const filePath = path.join(tmpDir, "no-such-file.txt");

    const result = await callTool([tmpDir], { path: filePath });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error:");
  });

  it("errors when path is outside sandbox", async () => {
    const filePath = path.join(os.tmpdir(), "outside-sandbox.txt");

    const result = await callTool([tmpDir], { path: filePath });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("deletes file inside directory, directory remains intact", async () => {
    const subDir = path.join(tmpDir, "subdir");
    await fs.mkdir(subDir);
    const filePath = path.join(subDir, "inner.txt");
    await fs.writeFile(filePath, "data", "utf-8");

    const result = await callTool([tmpDir], { path: filePath });

    expect(result.isError).toBeUndefined();
    await expect(fs.access(filePath)).rejects.toThrow();
    const stat = await fs.stat(subDir);
    expect(stat.isDirectory()).toBe(true);
  });
});
