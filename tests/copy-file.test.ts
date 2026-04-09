import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerCopyFileTool } from "../src/tools/copy-file.js";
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
  registerCopyFileTool(server, context);
  await server.connect(new FakeTransport());

  const result = await (server as any)._registeredTools["copy_file"].handler(
    args,
  );
  return result;
}

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "copy-file-test-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("copy_file tool", () => {
  it("copies a file successfully", async () => {
    const srcPath = path.join(tmpDir, "source.txt");
    const dstPath = path.join(tmpDir, "dest.txt");
    await fs.writeFile(srcPath, "hello world", "utf-8");

    const result = await callTool([tmpDir], {
      source: srcPath,
      destination: dstPath,
    });

    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe(
      `Successfully copied ${srcPath} to ${dstPath}`,
    );

    const copied = await fs.readFile(dstPath, "utf-8");
    expect(copied).toBe("hello world");

    const original = await fs.readFile(srcPath, "utf-8");
    expect(original).toBe("hello world");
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

  it("errors when destination is outside sandbox", async () => {
    const srcPath = path.join(tmpDir, "source.txt");
    const dstPath = path.join(os.tmpdir(), "outside-dest.txt");
    await fs.writeFile(srcPath, "content", "utf-8");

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

  it("errors when source is a directory", async () => {
    const srcPath = path.join(tmpDir, "subdir");
    const dstPath = path.join(tmpDir, "dest.txt");
    await fs.mkdir(srcPath);

    const result = await callTool([tmpDir], {
      source: srcPath,
      destination: dstPath,
    });

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("is a directory");
  });
});
