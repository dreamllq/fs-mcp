import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerMoveFileTool } from "../src/tools/move-file.js";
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
  registerMoveFileTool(server, context);
  await server.connect(new FakeTransport());

  const result = await (server as any)._registeredTools["move_file"].handler(
    args,
  );
  return result;
}

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "move-file-test-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("move_file tool", () => {
  it("moves a file successfully", async () => {
    const srcPath = path.join(tmpDir, "source.txt");
    const dstPath = path.join(tmpDir, "dest.txt");
    await fs.writeFile(srcPath, "hello world", "utf-8");

    const result = await callTool([tmpDir], {
      source: srcPath,
      destination: dstPath,
    });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe(
      `Successfully moved ${srcPath} to ${dstPath}`,
    );

    const moved = await fs.readFile(dstPath, "utf-8");
    expect(moved).toBe("hello world");

    await expect(fs.stat(srcPath)).rejects.toThrow();
  });

  it("errors when destination already exists", async () => {
    const srcPath = path.join(tmpDir, "source.txt");
    const dstPath = path.join(tmpDir, "dest.txt");
    await fs.writeFile(srcPath, "source content", "utf-8");
    await fs.writeFile(dstPath, "dest content", "utf-8");

    const result = await callTool([tmpDir], {
      source: srcPath,
      destination: dstPath,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Destination already exists");

    const dstContent = await fs.readFile(dstPath, "utf-8");
    expect(dstContent).toBe("dest content");

    const srcContent = await fs.readFile(srcPath, "utf-8");
    expect(srcContent).toBe("source content");
  });

  it("errors when source is outside sandbox", async () => {
    const srcPath = path.join(os.tmpdir(), "outside-source.txt");
    const dstPath = path.join(tmpDir, "dest.txt");

    const result = await callTool([tmpDir], {
      source: srcPath,
      destination: dstPath,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("errors when source does not exist", async () => {
    const srcPath = path.join(tmpDir, "nonexistent.txt");
    const dstPath = path.join(tmpDir, "dest.txt");

    const result = await callTool([tmpDir], {
      source: srcPath,
      destination: dstPath,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Source file does not exist");
  });

  it("moves file between directories", async () => {
    const srcDir = path.join(tmpDir, "src-dir");
    const dstDir = path.join(tmpDir, "dst-dir");
    await fs.mkdir(srcDir);
    await fs.mkdir(dstDir);

    const srcPath = path.join(srcDir, "file.txt");
    const dstPath = path.join(dstDir, "file.txt");
    await fs.writeFile(srcPath, "cross-dir content", "utf-8");

    const result = await callTool([tmpDir], {
      source: srcPath,
      destination: dstPath,
    });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe(
      `Successfully moved ${srcPath} to ${dstPath}`,
    );

    const moved = await fs.readFile(dstPath, "utf-8");
    expect(moved).toBe("cross-dir content");

    await expect(fs.stat(srcPath)).rejects.toThrow();
  });
});
