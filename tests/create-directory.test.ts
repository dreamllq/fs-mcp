import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerCreateDirectoryTool } from "../src/tools/create-directory.js";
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
  registerCreateDirectoryTool(server, context);
  await server.connect(new FakeTransport());

  const result = await (server as any)._registeredTools["create_directory"]
    .handler(args);
  return result;
}

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "create-dir-test-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("create_directory tool", () => {
  it("creates a single directory", async () => {
    const dirPath = path.join(tmpDir, "newdir");
    const result = await callTool([tmpDir], { path: dirPath });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe(
      `Successfully created directory ${dirPath}`,
    );

    const stat = await fs.stat(dirPath);
    expect(stat.isDirectory()).toBe(true);
  });

  it("creates nested directories with recursive=true", async () => {
    const dirPath = path.join(tmpDir, "a", "b", "c");
    const result = await callTool([tmpDir], {
      path: dirPath,
      recursive: true,
    });

    expect(result.isError).toBeUndefined();
    const stat = await fs.stat(dirPath);
    expect(stat.isDirectory()).toBe(true);
  });

  it("errors on nested directory with recursive=false when parent missing", async () => {
    const dirPath = path.join(tmpDir, "nonexistent", "child");
    const result = await callTool([tmpDir], {
      path: dirPath,
      recursive: false,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error:");
  });

  it("is idempotent — creating an existing directory does not error", async () => {
    const dirPath = path.join(tmpDir, "existing");
    await fs.mkdir(dirPath);

    const result = await callTool([tmpDir], { path: dirPath });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe(
      `Successfully created directory ${dirPath}`,
    );
  });

  it("errors when path is outside sandbox", async () => {
    const dirPath = path.join(os.tmpdir(), "outside-sandbox-dir");
    const result = await callTool([tmpDir], { path: dirPath });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });
});
