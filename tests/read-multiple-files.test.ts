import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerReadMultipleFilesTool } from "../src/tools/read-multiple-files.js";
import { FileServerContext } from "../src/types.js";

type ToolHandler = (args: Record<string, unknown>) => Promise<unknown>;

function createMockServer(): { handler: ToolHandler } & {
  registerTool: (
    name: string,
    config: unknown,
    handler: ToolHandler,
  ) => void;
} {
  let capturedHandler: ToolHandler | null = null;
  return {
    registerTool(
      _name: string,
      _config: unknown,
      handler: ToolHandler,
    ) {
      capturedHandler = handler;
    },
    get handler() {
      if (!capturedHandler) throw new Error("No tool registered");
      return capturedHandler;
    },
  };
}

let tmpDir: string;
let server: ReturnType<typeof createMockServer>;
const context: FileServerContext = { allowedDirectories: [] };

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "rmf-test-"));
  context.allowedDirectories = [tmpDir];
  server = createMockServer();
  registerReadMultipleFilesTool(
    server as unknown as Parameters<typeof registerReadMultipleFilesTool>[0],
    context,
  );
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("read_multiple_files", () => {
  it("reads all valid files and returns concatenated content with labels", async () => {
    const file1 = path.join(tmpDir, "a.txt");
    const file2 = path.join(tmpDir, "b.txt");
    await fs.writeFile(file1, "content A", "utf-8");
    await fs.writeFile(file2, "content B", "utf-8");

    const result = await server.handler({ paths: [file1, file2] });

    expect(result).toEqual({
      content: [
        {
          type: "text",
          text: `--- ${file1} ---\ncontent A\n--- ${file2} ---\ncontent B`,
        },
      ],
    });
  });

  it("handles partial failures with inline error for missing file", async () => {
    const file1 = path.join(tmpDir, "exists.txt");
    const file2 = path.join(tmpDir, "missing.txt");
    await fs.writeFile(file1, "I exist", "utf-8");

    const result = await server.handler({ paths: [file1, file2] });
    const text = (result as { content: [{ text: string }] }).content[0].text;

    expect(text).toContain(`--- ${file1} ---`);
    expect(text).toContain("I exist");
    expect(text).toContain(`--- ${file2} ---`);
    expect(text).toContain("Error: ENOENT");
    expect(text).toContain("no such file or directory");
  });

  it("handles sandbox rejection with inline error for path outside allowed dir", async () => {
    const insideFile = path.join(tmpDir, "inside.txt");
    const outsideFile = "/etc/passwd";
    await fs.writeFile(insideFile, "safe content", "utf-8");

    const result = await server.handler({
      paths: [insideFile, outsideFile],
    });

    const text = (result as { content: [{ text: string }] }).content[0].text;
    expect(text).toContain(`--- ${insideFile} ---`);
    expect(text).toContain("safe content");
    expect(text).toContain(`--- ${outsideFile} ---`);
    expect(text).toContain("Access denied");
  });

  it("returns error for paths array exceeding 20 entries", async () => {
    const paths = Array.from({ length: 21 }, (_, i) =>
      path.join(tmpDir, `file${i}.txt`),
    );

    const result = await server.handler({ paths });

    expect(result).toEqual({
      content: [
        {
          type: "text",
          text: "Error: Too many paths provided. Maximum is 20.",
        },
      ],
      isError: true,
    });
  });

  it("returns empty text for empty paths array", async () => {
    const result = await server.handler({ paths: [] });

    expect(result).toEqual({
      content: [{ type: "text", text: "" }],
    });
  });

  it("reads a single file correctly", async () => {
    const file = path.join(tmpDir, "single.txt");
    await fs.writeFile(file, "solo content", "utf-8");

    const result = await server.handler({ paths: [file] });

    expect(result).toEqual({
      content: [
        {
          type: "text",
          text: `--- ${file} ---\nsolo content`,
        },
      ],
    });
  });
});
