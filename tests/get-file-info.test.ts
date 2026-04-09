import { describe, it, expect, afterAll, beforeAll } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerGetFileInfoTool } from "../src/tools/get-file-info.js";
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
  } as unknown as Parameters<typeof registerGetFileInfoTool>[0];
}

let tmpDir: string;
let context: FileServerContext;

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "get-file-info-test-"));
  context = { allowedDirectories: [tmpDir] };
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("registerGetFileInfoTool", () => {
  it("returns info for a regular file", async () => {
    const filePath = path.join(tmpDir, "regular.txt");
    await fs.writeFile(filePath, "Hello, World!", "utf-8");

    const server = createMockServer();
    registerGetFileInfoTool(server, context);

    const result = (await capturedCallback!({ path: filePath })) as {
      content: Array<{ type: string; text: string }>;
    };
    expect(result.content[0].type).toBe("text");
    expect(result.content[0].text).toContain("Type: file");
    expect(result.content[0].text).toMatch(/Size: \d+ bytes/);
    expect(result.content[0].text).toContain("Created:");
    expect(result.content[0].text).toContain("Modified:");
    expect(result.content[0].text).toContain("Permissions:");
    expect(result).not.toHaveProperty("isError");
  });

  it("returns info for a directory", async () => {
    const dirPath = path.join(tmpDir, "subdir");
    await fs.mkdir(dirPath);

    const server = createMockServer();
    registerGetFileInfoTool(server, context);

    const result = (await capturedCallback!({ path: dirPath })) as {
      content: Array<{ type: string; text: string }>;
    };
    expect(result.content[0].text).toContain("Type: directory");
    expect(result).not.toHaveProperty("isError");
  });

  it("returns info for a symlink", async () => {
    const targetPath = path.join(tmpDir, "target.txt");
    const linkPath = path.join(tmpDir, "link.txt");
    await fs.writeFile(targetPath, "target content", "utf-8");
    await fs.symlink(targetPath, linkPath);

    const server = createMockServer();
    registerGetFileInfoTool(server, context);

    const result = (await capturedCallback!({ path: linkPath })) as {
      content: Array<{ type: string; text: string }>;
    };
    expect(result.content[0].text).toContain("Type: symlink");
    expect(result.content[0].text).toContain("Symlink target:");
    expect(result).not.toHaveProperty("isError");
  });

  it("returns error for path outside sandbox", async () => {
    const server = createMockServer();
    registerGetFileInfoTool(server, context);

    const result = (await capturedCallback!({
      path: "/etc/passwd",
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("returns error for non-existent path", async () => {
    const filePath = path.join(tmpDir, "nope.txt");

    const server = createMockServer();
    registerGetFileInfoTool(server, context);

    const result = (await capturedCallback!({ path: filePath })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error:");
  });
});
