import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs/promises";
import * as os from "os";
import * as path from "path";
import { registerReadBinaryFileTool } from "../src/tools/read-binary-file.js";
import { FileServerContext } from "../src/types.js";

type ToolHandler = (args: { path: string }) => Promise<unknown>;

let tmpDir: string;
let capturedHandler: ToolHandler | null = null;

function createMockServer(): {
  registerTool: (
    name: string,
    config: unknown,
    handler: ToolHandler,
  ) => void;
} {
  return {
    registerTool(
      _name: string,
      _config: unknown,
      handler: ToolHandler,
    ) {
      capturedHandler = handler;
    },
  };
}

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "rbf-test-"));
  capturedHandler = null;
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe("read_binary_file tool", () => {
  function setupServer(): ToolHandler {
    const mockServer = createMockServer();
    const context: FileServerContext = { allowedDirectories: [tmpDir] };
    registerReadBinaryFileTool(
      mockServer as never,
      context,
    );
    expect(capturedHandler).not.toBeNull();
    return capturedHandler!;
  }

  it("returns base64 data with correct MIME type for binary file", async () => {
    const handler = setupServer();
    const file = path.join(tmpDir, "test.bin");
    const buf = Buffer.from([0x00, 0x01, 0x02, 0x03]);
    await fs.writeFile(file, buf);

    const result = (await handler({ path: file })) as {
      content: Array<{
        type: string;
        resource: { uri: string; mimeType: string; blob: string };
      }>;
    };

    expect(result.content).toHaveLength(1);
    expect(result.content[0].type).toBe("resource");
    expect(result.content[0].resource.mimeType).toBe("application/octet-stream");
    expect(result.content[0].resource.blob).toBe(buf.toString("base64"));
  });

  it("returns type image for PNG file", async () => {
    const handler = setupServer();
    const file = path.join(tmpDir, "photo.png");
    const buf = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    await fs.writeFile(file, buf);

    const result = (await handler({ path: file })) as {
      content: Array<{ type: string; data: string; mimeType: string }>;
    };

    expect(result.content[0].type).toBe("image");
    expect(result.content[0].mimeType).toBe("image/png");
    expect(result.content[0].data).toBe(buf.toString("base64"));
  });

  it("returns type audio for MP3 file", async () => {
    const handler = setupServer();
    const file = path.join(tmpDir, "song.mp3");
    const buf = Buffer.from([0xff, 0xfb, 0x90, 0x44]);
    await fs.writeFile(file, buf);

    const result = (await handler({ path: file })) as {
      content: Array<{ type: string; data: string; mimeType: string }>;
    };

    expect(result.content[0].type).toBe("audio");
    expect(result.content[0].mimeType).toBe("audio/mpeg");
  });

  it("returns type blob (resource) for unknown extension", async () => {
    const handler = setupServer();
    const file = path.join(tmpDir, "data.xyz");
    await fs.writeFile(file, Buffer.from("binary-data"));

    const result = (await handler({ path: file })) as {
      content: Array<{
        type: string;
        resource: { uri: string; mimeType: string; blob: string };
      }>;
    };

    expect(result.content[0].type).toBe("resource");
    expect(result.content[0].resource.mimeType).toBe("application/octet-stream");
  });

  it("returns error for file outside sandbox", async () => {
    const handler = setupServer();
    const outsideFile = path.join(os.tmpdir(), "outside-sandbox-test.bin");
    await fs.writeFile(outsideFile, Buffer.from("secret"));

    try {
      const result = (await handler({ path: outsideFile })) as {
        content: Array<{ type: string; text: string }>;
        isError: boolean;
      };

      expect(result.isError).toBe(true);
      expect(result.content[0].type).toBe("text");
      expect(result.content[0].text).toContain("Access denied");
    } finally {
      await fs.unlink(outsideFile).catch(() => {});
    }
  });

  it("returns error for non-existent file", async () => {
    const handler = setupServer();
    const file = path.join(tmpDir, "does-not-exist.bin");

    const result = (await handler({ path: file })) as {
      content: Array<{ type: string; text: string }>;
      isError: boolean;
    };

    expect(result.isError).toBe(true);
    expect(result.content[0].type).toBe("text");
    expect(result.content[0].text).toContain("Error:");
  });
});
