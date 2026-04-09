import { describe, it, expect, afterAll, beforeAll } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerListDirectoryTool } from "../src/tools/list-directory.js";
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
  } as unknown as Parameters<typeof registerListDirectoryTool>[0];
}

let tmpDir: string;
let context: FileServerContext;

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "list-dir-test-"));
  context = { allowedDirectories: [tmpDir] };
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("registerListDirectoryTool", () => {
  it("lists directory with files and subdirectories", async () => {
    await fs.writeFile(path.join(tmpDir, "a.txt"), "hello", "utf-8");
    await fs.mkdir(path.join(tmpDir, "subdir"));
    await fs.writeFile(path.join(tmpDir, "b.txt"), "world", "utf-8");

    const server = createMockServer();
    registerListDirectoryTool(server, context);

    const result = (await capturedCallback!({ path: tmpDir })) as {
      content: Array<{ type: string; text: string }>;
    };
    expect(result.content[0].type).toBe("text");
    const lines = result.content[0].text.split("\n");
    expect(lines).toContain("[FILE] a.txt");
    expect(lines).toContain("[FILE] b.txt");
    expect(lines).toContain("[DIR] subdir");
    expect(result).not.toHaveProperty("isError");
  });

  it("lists empty directory", async () => {
    const emptyDir = path.join(tmpDir, "empty");
    await fs.mkdir(emptyDir);

    const server = createMockServer();
    registerListDirectoryTool(server, context);

    const result = (await capturedCallback!({ path: emptyDir })) as {
      content: Array<{ type: string; text: string }>;
    };
    expect(result.content[0].text).toBe("");
    expect(result).not.toHaveProperty("isError");
  });

  it("returns error for path outside sandbox", async () => {
    const server = createMockServer();
    registerListDirectoryTool(server, context);

    const result = (await capturedCallback!({ path: "/etc" })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("returns error for non-existent directory", async () => {
    const missingDir = path.join(tmpDir, "nope");

    const server = createMockServer();
    registerListDirectoryTool(server, context);

    const result = (await capturedCallback!({ path: missingDir })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error:");
  });
});
