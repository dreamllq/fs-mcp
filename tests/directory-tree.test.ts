import { describe, it, expect, afterAll, beforeAll } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerDirectoryTreeTool } from "../src/tools/directory-tree.js";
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
  } as unknown as Parameters<typeof registerDirectoryTreeTool>[0];
}

let tmpDir: string;
let context: FileServerContext;

beforeAll(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "dir-tree-test-"));
  context = { allowedDirectories: [tmpDir] };

  // Create nested structure:
  // tmpDir/
  //   file1.txt
  //   file2.log
  //   subdir1/
  //     nested1.txt
  //     nested2.txt
  //     deep/
  //       level3.txt
  //       deeper/
  //         level4.txt
  //   subdir2/
  //     another.txt
  //   node_modules/
  //     pkg/
  //       index.js

  await fs.writeFile(path.join(tmpDir, "file1.txt"), "hello");
  await fs.writeFile(path.join(tmpDir, "file2.log"), "log data");

  const sub1 = path.join(tmpDir, "subdir1");
  await fs.mkdir(sub1, { recursive: true });
  await fs.writeFile(path.join(sub1, "nested1.txt"), "n1");
  await fs.writeFile(path.join(sub1, "nested2.txt"), "n2");

  const deep = path.join(sub1, "deep");
  await fs.mkdir(deep, { recursive: true });
  await fs.writeFile(path.join(deep, "level3.txt"), "l3");

  const deeper = path.join(deep, "deeper");
  await fs.mkdir(deeper, { recursive: true });
  await fs.writeFile(path.join(deeper, "level4.txt"), "l4");

  const sub2 = path.join(tmpDir, "subdir2");
  await fs.mkdir(sub2, { recursive: true });
  await fs.writeFile(path.join(sub2, "another.txt"), "a1");

  const nm = path.join(tmpDir, "node_modules");
  await fs.mkdir(path.join(nm, "pkg"), { recursive: true });
  await fs.writeFile(path.join(nm, "pkg", "index.js"), "export {}");
});

afterAll(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("registerDirectoryTreeTool", () => {
  it("returns correct JSON tree for nested structure", async () => {
    const server = createMockServer();
    registerDirectoryTreeTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      maxDepth: -1,
    })) as {
      content: Array<{ type: string; text: string }>;
    };

    expect(result).not.toHaveProperty("isError");

    const tree = JSON.parse(result.content[0].text);
    expect(tree.name).toBe(path.basename(tmpDir));
    expect(tree.type).toBe("directory");

    const childNames = tree.children.map(
      (c: { name: string }) => c.name,
    );
    expect(childNames).toContain("file1.txt");
    expect(childNames).toContain("file2.log");
    expect(childNames).toContain("subdir1");
    expect(childNames).toContain("subdir2");

    const sub1 = tree.children.find(
      (c: { name: string }) => c.name === "subdir1",
    );
    expect(sub1.type).toBe("directory");
    expect(sub1.children).toHaveLength(3);

    const deep = sub1.children.find(
      (c: { name: string }) => c.name === "deep",
    );
    expect(deep.children).toHaveLength(2);
    const deeper = deep.children.find(
      (c: { name: string }) => c.name === "deeper",
    );
    expect(deeper.type).toBe("directory");
    expect(deeper.children).toHaveLength(1);
    expect(deeper.children[0].name).toBe("level4.txt");

    const file1 = tree.children.find(
      (c: { name: string }) => c.name === "file1.txt",
    );
    expect(file1.type).toBe("file");
    expect(file1).not.toHaveProperty("children");
  });

  it("respects maxDepth limit with _truncated flag", async () => {
    const server = createMockServer();
    registerDirectoryTreeTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      maxDepth: 2,
    })) as { content: Array<{ type: string; text: string }> };

    const tree = JSON.parse(result.content[0].text);

    const sub1 = tree.children.find(
      (c: { name: string }) => c.name === "subdir1",
    );
    const deep = sub1.children.find(
      (c: { name: string }) => c.name === "deep",
    );

    // deep is at depth 2 relative to root, so its children should be truncated
    expect(deep.children).toEqual([]);
    expect(deep._truncated).toBe(true);
  });

  it("defaults maxDepth to 3", async () => {
    const server = createMockServer();
    registerDirectoryTreeTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
    })) as { content: Array<{ type: string; text: string }> };

    const tree = JSON.parse(result.content[0].text);

    // depth 0: root, depth 1: subdir1, depth 2: deep, depth 3: deeper
    // default depth 3 means deeper's children should be truncated
    const sub1 = tree.children.find(
      (c: { name: string }) => c.name === "subdir1",
    );
    const deep = sub1.children.find(
      (c: { name: string }) => c.name === "deep",
    );
    const deeper = deep.children.find(
      (c: { name: string }) => c.name === "deeper",
    );
    expect(deeper._truncated).toBe(true);
    expect(deeper.children).toEqual([]);
  });

  it("supports maxDepth -1 for unlimited traversal", async () => {
    const server = createMockServer();
    registerDirectoryTreeTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      maxDepth: -1,
    })) as { content: Array<{ type: string; text: string }> };

    const tree = JSON.parse(result.content[0].text);

    const sub1 = tree.children.find(
      (c: { name: string }) => c.name === "subdir1",
    );
    const deep = sub1.children.find(
      (c: { name: string }) => c.name === "deep",
    );
    const deeper = deep.children.find(
      (c: { name: string }) => c.name === "deeper",
    );

    // With -1, all levels should be fully explored
    expect(deeper._truncated).toBeUndefined();
    expect(deeper.children).toHaveLength(1);
    expect(deeper.children[0].name).toBe("level4.txt");
  });

  it("excludes entries matching exclude patterns", async () => {
    const server = createMockServer();
    registerDirectoryTreeTool(server, context);

    const result = (await capturedCallback!({
      path: tmpDir,
      excludePatterns: ["node_modules", "*.log"],
    })) as { content: Array<{ type: string; text: string }> };

    const tree = JSON.parse(result.content[0].text);
    const childNames = tree.children.map(
      (c: { name: string }) => c.name,
    );

    expect(childNames).not.toContain("node_modules");
    expect(childNames).not.toContain("file2.log");
    expect(childNames).toContain("file1.txt");
    expect(childNames).toContain("subdir1");
  });

  it("returns error for path outside sandbox", async () => {
    const server = createMockServer();
    registerDirectoryTreeTool(server, context);

    const result = (await capturedCallback!({
      path: "/etc",
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Access denied");
  });

  it("returns error for non-existent directory", async () => {
    const server = createMockServer();
    registerDirectoryTreeTool(server, context);

    const result = (await capturedCallback!({
      path: path.join(tmpDir, "no-such-dir"),
    })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("Error:");
  });
});
