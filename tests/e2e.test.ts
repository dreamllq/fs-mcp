import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import { JSONRPCMessage } from "@modelcontextprotocol/sdk/types.js";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerTools } from "../src/tools/index.js";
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

const TOOL_NAMES = [
  "ping",
  "list_allowed_directories",
  "read_file",
  "read_binary_file",
  "read_multiple_files",
  "write_file",
  "append_file",
  "edit_file",
  "list_directory",
  "directory_tree",
  "create_directory",
  "delete_directory",
  "delete_file",
  "move_file",
  "copy_file",
  "search_files",
  "search_content",
  "get_file_info",
] as const;

async function createServer(
  allowedDirs: string[],
): Promise<{ server: McpServer; tools: Record<string, { handler: (args: any) => Promise<any> }> }> {
  const server = new McpServer({ name: "test", version: "1.0.0" });
  const context: FileServerContext = { allowedDirectories: allowedDirs };
  registerTools(server, context);
  await server.connect(new FakeTransport());
  const tools = (server as any)._registeredTools as Record<
    string,
    { handler: (args: any) => Promise<any> }
  >;
  return { server, tools };
}

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "e2e-fs-mcp-"));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("E2E: all 18 tools registered", () => {
  it("registers exactly 18 tools", async () => {
    const { tools } = await createServer([tmpDir]);
    for (const name of TOOL_NAMES) {
      expect(tools[name], `tool "${name}" should be registered`).toBeDefined();
      expect(typeof tools[name].handler, `tool "${name}" handler should be a function`).toBe(
        "function",
      );
    }
    expect(Object.keys(tools)).toHaveLength(18);
  });
});

describe("E2E: full file lifecycle", () => {
  it("ping returns pong", async () => {
    const { tools } = await createServer([tmpDir]);
    const result = await tools.ping.handler({});
    expect(result.content[0].text).toBe("pong");
  });

  it("list_allowed_directories returns sandbox config", async () => {
    const { tools } = await createServer([tmpDir]);
    const result = await tools.list_allowed_directories.handler({});
    expect(result.content[0].text).toBe(tmpDir);
  });

  it("create_directory → write_file → read_file → verify content", async () => {
    const { tools } = await createServer([tmpDir]);
    const subDir = path.join(tmpDir, "sub");
    const filePath = path.join(subDir, "hello.txt");

    await tools.create_directory.handler({ path: subDir });
    const stat = await fs.stat(subDir);
    expect(stat.isDirectory()).toBe(true);

    await tools.write_file.handler({ path: filePath, content: "Hello World" });
    const writeResult = await tools.read_file.handler({ path: filePath });
    expect(writeResult.content[0].text).toContain("Hello World");
  });

  it("edit_file applies changes correctly", async () => {
    const { tools } = await createServer([tmpDir]);
    const filePath = path.join(tmpDir, "edit-me.txt");

    await tools.write_file.handler({ path: filePath, content: "foo bar baz" });
    await tools.edit_file.handler({
      path: filePath,
      edits: [{ oldText: "bar", newText: "REPLACED" }],
    });

    const result = await tools.read_file.handler({ path: filePath });
    expect(result.content[0].text).toContain("foo REPLACED baz");
  });

  it("append_file adds content to existing file", async () => {
    const { tools } = await createServer([tmpDir]);
    const filePath = path.join(tmpDir, "append.txt");

    await tools.write_file.handler({ path: filePath, content: "line1\n" });
    await tools.append_file.handler({ path: filePath, content: "line2\n" });

    const result = await tools.read_file.handler({ path: filePath });
    expect(result.content[0].text).toBe("line1\nline2\n");
  });

  it("search_files finds files by glob", async () => {
    const { tools } = await createServer([tmpDir]);
    await tools.write_file.handler({ path: path.join(tmpDir, "a.txt"), content: "a" });
    await tools.write_file.handler({ path: path.join(tmpDir, "b.md"), content: "b" });

    const result = await tools.search_files.handler({ path: tmpDir, pattern: "*.txt" });
    expect(result.content[0].text).toContain("a.txt");
    expect(result.content[0].text).not.toContain("b.md");
  });

  it("search_content finds text in files", async () => {
    const { tools } = await createServer([tmpDir]);
    await tools.write_file.handler({ path: path.join(tmpDir, "find.txt"), content: "needle here" });

    const result = await tools.search_content.handler({
      path: tmpDir,
      pattern: "needle",
    });
    expect(result.content[0].text).toContain("needle here");
  });

  it("get_file_info returns metadata", async () => {
    const { tools } = await createServer([tmpDir]);
    const filePath = path.join(tmpDir, "info.txt");
    await tools.write_file.handler({ path: filePath, content: "info" });

    const result = await tools.get_file_info.handler({ path: filePath });
    const text = result.content[0].text;
    expect(text).toContain("Size:");
    expect(text).toContain("Modified:");
  });

  it("list_directory shows entries", async () => {
    const { tools } = await createServer([tmpDir]);
    await tools.write_file.handler({ path: path.join(tmpDir, "listed.txt"), content: "x" });

    const result = await tools.list_directory.handler({ path: tmpDir });
    expect(result.content[0].text).toContain("listed.txt");
  });

  it("directory_tree returns nested structure", async () => {
    const { tools } = await createServer([tmpDir]);
    const sub = path.join(tmpDir, "tree-sub");
    await tools.create_directory.handler({ path: sub });
    await tools.write_file.handler({ path: path.join(sub, "leaf.txt"), content: "leaf" });

    const result = await tools.directory_tree.handler({ path: tmpDir });
    expect(result.content[0].text).toContain("tree-sub");
    expect(result.content[0].text).toContain("leaf.txt");
  });

  it("move_file relocates a file", async () => {
    const { tools } = await createServer([tmpDir]);
    const src = path.join(tmpDir, "src.txt");
    const dst = path.join(tmpDir, "dst.txt");
    await tools.write_file.handler({ path: src, content: "moved" });

    await tools.move_file.handler({ source: src, destination: dst });

    await expect(fs.stat(src)).rejects.toThrow();
    const dstContent = await fs.readFile(dst, "utf-8");
    expect(dstContent).toBe("moved");
  });

  it("copy_file duplicates a file", async () => {
    const { tools } = await createServer([tmpDir]);
    const src = path.join(tmpDir, "orig.txt");
    const dst = path.join(tmpDir, "clone.txt");
    await tools.write_file.handler({ path: src, content: "copied" });

    await tools.copy_file.handler({ source: src, destination: dst });

    const content = await fs.readFile(dst, "utf-8");
    expect(content).toBe("copied");
    await expect(fs.stat(src)).resolves.toBeDefined();
  });

  it("read_multiple_files returns all file contents", async () => {
    const { tools } = await createServer([tmpDir]);
    const f1 = path.join(tmpDir, "m1.txt");
    const f2 = path.join(tmpDir, "m2.txt");
    await tools.write_file.handler({ path: f1, content: "one" });
    await tools.write_file.handler({ path: f2, content: "two" });

    const result = await tools.read_multiple_files.handler({ paths: [f1, f2] });
    expect(result.content[0].text).toContain("one");
    expect(result.content[0].text).toContain("two");
  });

  it("delete_file removes the file", async () => {
    const { tools } = await createServer([tmpDir]);
    const filePath = path.join(tmpDir, "gone.txt");
    await tools.write_file.handler({ path: filePath, content: "bye" });

    await tools.delete_file.handler({ path: filePath });
    await expect(fs.stat(filePath)).rejects.toThrow();
  });

  it("delete_directory removes the directory", async () => {
    const { tools } = await createServer([tmpDir]);
    const subDir = path.join(tmpDir, "rmdir");
    await tools.create_directory.handler({ path: subDir });

    await tools.delete_directory.handler({ path: subDir });
    await expect(fs.stat(subDir)).rejects.toThrow();
  });
});

describe("E2E: sandbox enforcement", () => {
  it("blocks reading files outside allowed directories", async () => {
    const { tools } = await createServer([tmpDir]);
    const result = await tools.read_file.handler({ path: "/etc/passwd" });
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("blocks writing files outside allowed directories", async () => {
    const { tools } = await createServer([tmpDir]);
    const outsidePath = path.join(os.tmpdir(), "e2e-outside-" + Date.now(), "bad.txt");
    const result = await tools.write_file.handler({ path: outsidePath, content: "nope" });
    expect(result.isError).toBe(true);
  });

  it("blocks deleting files outside allowed directories", async () => {
    const { tools } = await createServer([tmpDir]);
    const result = await tools.delete_file.handler({ path: "/etc/hosts" });
    expect(result.isError).toBe(true);
  });
});
