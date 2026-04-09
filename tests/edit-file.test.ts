import { describe, it, expect, afterAll, beforeAll } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerEditFileTool } from "../src/tools/edit-file.js";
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
  } as unknown as Parameters<typeof registerEditFileTool>[0];
}

let tmpDir: string;
let context: FileServerContext;

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "edit-file-test-"));
  context = { allowedDirectories: [tmpDir] };
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("registerEditFileTool", () => {
  it("single edit — replaces oldText with newText", async () => {
    const filePath = path.join(tmpDir, "single.txt");
    await fs.writeFile(filePath, "Hello World", "utf-8");

    const server = createMockServer();
    registerEditFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      edits: [{ oldText: "World", newText: "MCP" }],
    })) as { content: Array<{ type: string; text: string }> };

    expect(result).not.toHaveProperty("isError");
    expect(result.content[0].text).toContain("-Hello World");
    expect(result.content[0].text).toContain("+Hello MCP");

    const written = await fs.readFile(filePath, "utf-8");
    expect(written).toBe("Hello MCP");
  });

  it("multiple edits — applied sequentially", async () => {
    const filePath = path.join(tmpDir, "multi.txt");
    await fs.writeFile(filePath, "foo bar baz", "utf-8");

    const server = createMockServer();
    registerEditFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      edits: [
        { oldText: "foo", newText: "one" },
        { oldText: "bar", newText: "two" },
        { oldText: "baz", newText: "three" },
      ],
    })) as { content: Array<{ type: string; text: string }> };

    expect(result).not.toHaveProperty("isError");

    const written = await fs.readFile(filePath, "utf-8");
    expect(written).toBe("one two three");
  });

  it("dryRun mode — returns diff but does NOT modify file", async () => {
    const filePath = path.join(tmpDir, "dryrun.txt");
    await fs.writeFile(filePath, "original content", "utf-8");

    const server = createMockServer();
    registerEditFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      edits: [{ oldText: "original", newText: "modified" }],
      dryRun: true,
    })) as { content: Array<{ type: string; text: string }> };

    expect(result).not.toHaveProperty("isError");
    expect(result.content[0].text).toContain("-original content");
    expect(result.content[0].text).toContain("+modified content");

    const unchanged = await fs.readFile(filePath, "utf-8");
    expect(unchanged).toBe("original content");
  });

  it("missing oldText → error with details", async () => {
    const filePath = path.join(tmpDir, "notfound.txt");
    await fs.writeFile(filePath, "Hello World", "utf-8");

    const server = createMockServer();
    registerEditFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      edits: [{ oldText: "does not exist", newText: "x" }],
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("oldText not found");
    expect(result.content[0].text).toContain("does not exist");
  });

  it("ambiguous match (oldText appears multiple times) → error", async () => {
    const filePath = path.join(tmpDir, "ambiguous.txt");
    await fs.writeFile(filePath, "ha ha ha", "utf-8");

    const server = createMockServer();
    registerEditFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      edits: [{ oldText: "ha", newText: "yo" }],
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("found 3 times");
    expect(result.content[0].text).toContain("ambiguous");
  });

  it("empty oldText → rejected with error", async () => {
    const filePath = path.join(tmpDir, "empty-old.txt");
    await fs.writeFile(filePath, "some content", "utf-8");

    const server = createMockServer();
    registerEditFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      edits: [{ oldText: "", newText: "replacement" }],
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("oldText must not be empty");
  });

  it("CRLF normalization — CRLF content can be matched with LF oldText", async () => {
    const filePath = path.join(tmpDir, "crlf.txt");
    await fs.writeFile(filePath, "line1\r\nline2\r\nline3", "utf-8");

    const server = createMockServer();
    registerEditFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      edits: [{ oldText: "line1\nline2", newText: "replaced" }],
    })) as { content: Array<{ type: string; text: string }> };

    expect(result).not.toHaveProperty("isError");
    expect(result.content[0].text).toContain("+replaced");
    expect(result.content[0].text).toContain("-line1");
    expect(result.content[0].text).toContain("-line2");

    const written = await fs.readFile(filePath, "utf-8");
    expect(written).toBe("replaced\nline3");
  });

  it("edit on empty file — oldText not found → error", async () => {
    const filePath = path.join(tmpDir, "empty.txt");
    await fs.writeFile(filePath, "", "utf-8");

    const server = createMockServer();
    registerEditFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      edits: [{ oldText: "something", newText: "else" }],
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("oldText not found");
  });

  it("edit outside sandbox → access denied", async () => {
    const server = createMockServer();
    registerEditFileTool(server, context);

    const result = (await capturedCallback!({
      path: "/etc/passwd",
      edits: [{ oldText: "root", newText: "admin" }],
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("verify diff output format — contains expected +/- markers", async () => {
    const filePath = path.join(tmpDir, "diff-format.txt");
    await fs.writeFile(filePath, "alpha\nbeta\ngamma", "utf-8");

    const server = createMockServer();
    registerEditFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      edits: [{ oldText: "beta", newText: "BETA" }],
    })) as { content: Array<{ type: string; text: string }> };

    expect(result).not.toHaveProperty("isError");
    const diffText = result.content[0].text;
    expect(diffText).toContain("---");
    expect(diffText).toContain("+++");
    expect(diffText).toContain("-beta");
    expect(diffText).toContain("+BETA");
    expect(diffText).toContain(" alpha");
    expect(diffText).toContain(" gamma");
  });
});
