import { describe, it, expect, afterAll, beforeAll } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerAppendFileTool } from "../src/tools/append-file.js";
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
  } as unknown as Parameters<typeof registerAppendFileTool>[0];
}

let tmpDir: string;
let context: FileServerContext;

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "append-file-test-"));
  context = { allowedDirectories: [tmpDir] };
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("registerAppendFileTool", () => {
  it("appends to existing file", async () => {
    const filePath = path.join(tmpDir, "existing.txt");
    await fs.writeFile(filePath, "line1\n", "utf-8");

    const server = createMockServer();
    registerAppendFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      content: "line2\n",
    })) as {
      content: Array<{ type: string; text: string }>;
    };
    expect(result.content[0].type).toBe("text");
    expect(result.content[0].text).toContain("Successfully appended");
    expect(result).not.toHaveProperty("isError");

    const actual = await fs.readFile(filePath, "utf-8");
    expect(actual).toBe("line1\nline2\n");
  });

  it("creates new file if it does not exist", async () => {
    const filePath = path.join(tmpDir, "new-append.txt");

    const server = createMockServer();
    registerAppendFileTool(server, context);

    const result = (await capturedCallback!({
      path: filePath,
      content: "first line\n",
    })) as {
      content: Array<{ type: string; text: string }>;
    };
    expect(result.content[0].text).toContain("Successfully appended");
    expect(result).not.toHaveProperty("isError");

    const actual = await fs.readFile(filePath, "utf-8");
    expect(actual).toBe("first line\n");
  });

  it("returns error for path outside sandbox", async () => {
    const server = createMockServer();
    registerAppendFileTool(server, context);

    const result = (await capturedCallback!({
      path: "/etc/outside.txt",
      content: "hack",
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("appends multiple times — content accumulates correctly", async () => {
    const filePath = path.join(tmpDir, "multi.txt");

    const server = createMockServer();
    registerAppendFileTool(server, context);

    await capturedCallback!({ path: filePath, content: "AAA" });
    await capturedCallback!({ path: filePath, content: "BBB" });
    await capturedCallback!({ path: filePath, content: "CCC" });

    const actual = await fs.readFile(filePath, "utf-8");
    expect(actual).toBe("AAABBBCCC");
  });
});
