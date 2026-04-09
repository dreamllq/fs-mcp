import { describe, it, expect, beforeEach, afterEach } from "vitest";
import * as fs from "fs/promises";
import * as path from "path";
import * as os from "os";
import { validatePath, isPathWithinAllowed } from "../src/utils/path-validation.js";

describe("validatePath", () => {
  let tmpDir: string;
  let allowedDirs: string[];

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "fs-mcp-test-"));
    // Resolve real path (macOS /tmp -> /private/tmp)
    tmpDir = await fs.realpath(tmpDir);
    allowedDirs = [tmpDir];
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
  });

  // 1. Valid path within allowed dir
  it("returns resolved absolute path for valid path within allowed dir", async () => {
    const testFile = path.join(tmpDir, "test.txt");
    await fs.writeFile(testFile, "hello");
    const result = await validatePath(testFile, allowedDirs);
    expect(result).toBe(path.resolve(testFile));
  });

  // 2. Path with .. traversal
  it("rejects path traversal with ..", async () => {
    const malicious = path.join(tmpDir, "..", "..", "etc", "passwd");
    await expect(validatePath(malicious, allowedDirs)).rejects.toThrow(
      "Access denied",
    );
  });

  // 3. Path with null byte
  it("rejects path with null byte", async () => {
    await expect(
      validatePath(path.join(tmpDir, "file\0.txt"), allowedDirs),
    ).rejects.toThrow();
  });

  // 4. Symlink pointing outside allowed dir
  it("rejects symlink pointing outside allowed dir", async () => {
    const linkPath = path.join(tmpDir, "evil-link");
    await fs.symlink("/etc/passwd", linkPath);
    await expect(validatePath(linkPath, allowedDirs)).rejects.toThrow(
      "Access denied",
    );
  });

  // 5. Symlink chain leading outside
  it("rejects symlink chain that escapes allowed dir", async () => {
    const outsideDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "fs-mcp-outside-"),
    );
    try {
      const outsideFile = path.join(outsideDir, "secret.txt");
      await fs.writeFile(outsideFile, "secret");

      const link1 = path.join(tmpDir, "link1");
      const link2 = path.join(tmpDir, "link2");
      await fs.symlink(outsideFile, link1);
      await fs.symlink(link1, link2);

      await expect(validatePath(link2, allowedDirs)).rejects.toThrow(
        "Access denied",
      );
    } finally {
      await fs.rm(outsideDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // 6. Non-existent file in allowed dir
  it("returns valid path for non-existent file within allowed dir", async () => {
    const nonExistent = path.join(tmpDir, "does-not-exist.txt");
    const result = await validatePath(nonExistent, allowedDirs);
    expect(result).toBe(path.resolve(nonExistent));
  });

  // 7. Non-existent file outside allowed dir
  it("rejects non-existent file outside allowed dir", async () => {
    const nonExistent = "/definitely/outside/allowed/file.txt";
    await expect(validatePath(nonExistent, allowedDirs)).rejects.toThrow(
      "Access denied",
    );
  });

  // 8. Path exactly at allowed dir root
  it("accepts path exactly at allowed dir root", async () => {
    const result = await validatePath(tmpDir, allowedDirs);
    expect(result).toBe(tmpDir);
  });

  // 9. macOS /tmp vs /private/tmp
  it("handles macOS /tmp vs /private/tmp correctly", async () => {
    if (process.platform !== "darwin") {
      return;
    }
    const macTmpFile = path.join("/tmp", "fs-mcp-macos-test.txt");
    await fs.writeFile(macTmpFile, "hello");
    try {
      const result = await validatePath(macTmpFile, ["/tmp"]);
      const realResult = await fs.realpath(macTmpFile);
      expect(result).toBe(realResult);
    } finally {
      await fs.unlink(macTmpFile).catch(() => {});
    }
  });

  // 10. Path with spaces
  it("handles paths with spaces", async () => {
    const spacedDir = path.join(tmpDir, "my folder");
    await fs.mkdir(spacedDir);
    const testFile = path.join(spacedDir, "hello world.txt");
    await fs.writeFile(testFile, "content");
    const result = await validatePath(testFile, allowedDirs);
    expect(result).toBe(path.resolve(testFile));
  });

  // 11. Path with Unicode
  it("handles paths with Unicode characters", async () => {
    const unicodeFile = path.join(tmpDir, "café.txt");
    await fs.writeFile(unicodeFile, "bonjour");
    const result = await validatePath(unicodeFile, allowedDirs);
    expect(result).toBe(path.resolve(unicodeFile));
  });

  it("handles paths with CJK Unicode characters", async () => {
    const cjkFile = path.join(tmpDir, "文件.ts");
    await fs.writeFile(cjkFile, "hello");
    const result = await validatePath(cjkFile, allowedDirs);
    expect(result).toBe(path.resolve(cjkFile));
  });

  // 12. Relative path resolves and validates
  it("resolves relative paths to absolute and validates", async () => {
    const testFile = path.join(tmpDir, "relative.txt");
    await fs.writeFile(testFile, "data");
    // Use relative path from tmpDir
    const relativePath = "./relative.txt";
    const originalCwd = process.cwd();
    try {
      process.chdir(tmpDir);
      const result = await validatePath(relativePath, allowedDirs);
      expect(result).toBe(path.resolve(tmpDir, "relative.txt"));
    } finally {
      process.chdir(originalCwd);
    }
  });

  // 13. Multiple allowed dirs
  it("accepts path in any of multiple allowed dirs", async () => {
    const secondTmpDir = await fs.mkdtemp(
      path.join(os.tmpdir(), "fs-mcp-test2-"),
    );
    try {
      const secondAllowedDirs = [tmpDir, secondTmpDir];
      // Path in first dir
      const file1 = path.join(tmpDir, "a.txt");
      await fs.writeFile(file1, "1");
      const result1 = await validatePath(file1, secondAllowedDirs);
      expect(result1).toBe(path.resolve(file1));

      // Path in second dir
      const file2 = path.join(secondTmpDir, "b.txt");
      await fs.writeFile(file2, "2");
      const result2 = await validatePath(file2, secondAllowedDirs);
      expect(result2).toBe(await fs.realpath(file2));
    } finally {
      await fs.rm(secondTmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  // 14. Path with trailing slash
  it("handles path with trailing slash", async () => {
    const subDir = path.join(tmpDir, "subdir");
    await fs.mkdir(subDir);
    const result = await validatePath(subDir + "/", allowedDirs);
    // Should normalize trailing slash
    expect(result).toBe(subDir);
  });

  // 15. Empty allowed dirs
  it("rejects all paths when allowed dirs is empty", async () => {
    const testFile = path.join(tmpDir, "test.txt");
    await fs.writeFile(testFile, "data");
    await expect(validatePath(testFile, [])).rejects.toThrow("Access denied");
  });

  // 16. Deep nested path within allowed dir
  it("accepts deeply nested path within allowed dir", async () => {
    const deepDir = path.join(
      tmpDir,
      "a",
      "b",
      "c",
      "d",
      "e",
      "f",
      "g",
      "h",
      "i",
      "j",
    );
    await fs.mkdir(deepDir, { recursive: true });
    const deepFile = path.join(deepDir, "deep.txt");
    await fs.writeFile(deepFile, "deep");
    const result = await validatePath(deepFile, allowedDirs);
    expect(result).toBe(path.resolve(deepFile));
  });

  // 17. Path with double slashes
  it("normalizes paths with double slashes", async () => {
    const testFile = path.join(tmpDir, "test.txt");
    await fs.writeFile(testFile, "data");
    const doubleSlashed = tmpDir + "//test.txt";
    const result = await validatePath(doubleSlashed, allowedDirs);
    expect(result).toBe(path.resolve(testFile));
  });

  // 18. Path exactly matching existing file
  it("resolves path exactly matching a file", async () => {
    const testFile = path.join(tmpDir, "exact.txt");
    await fs.writeFile(testFile, "exact content");
    const result = await validatePath(testFile, allowedDirs);
    expect(result).toBe(path.resolve(testFile));
  });

  // 20. Empty string path
  it("rejects empty string path", async () => {
    await expect(validatePath("", allowedDirs)).rejects.toThrow();
  });

  // 21. Path with only dots
  it("rejects path that is only ..", async () => {
    const originalCwd = process.cwd();
    try {
      process.chdir(tmpDir);
      await expect(validatePath("../..", allowedDirs)).rejects.toThrow(
        "Access denied",
      );
    } finally {
      process.chdir(originalCwd);
    }
  });

  // 22. Multiple .. segments
  it("rejects path with multiple .. segments that escape", async () => {
    const malicious = path.join(tmpDir, "..", "..", "..", "etc", "hosts");
    await expect(validatePath(malicious, allowedDirs)).rejects.toThrow(
      "Access denied",
    );
  });

  // 23. Absolute path outside all allowed dirs
  it("rejects absolute path outside all allowed dirs", async () => {
    await expect(validatePath("/etc/passwd", allowedDirs)).rejects.toThrow(
      "Access denied",
    );
  });

  // 24. Symlink inside allowed dir pointing to another location inside allowed dir
  it("accepts symlink inside allowed dir pointing to within allowed dir", async () => {
    const targetFile = path.join(tmpDir, "target.txt");
    await fs.writeFile(targetFile, "target content");
    const linkPath = path.join(tmpDir, "link-to-target");
    await fs.symlink(targetFile, linkPath);

    const result = await validatePath(linkPath, allowedDirs);
    expect(result).toBe(await fs.realpath(linkPath));
  });

  // 25. Non-existent nested directory path
  it("validates non-existent nested directory based on parent", async () => {
    const nestedPath = path.join(
      tmpDir,
      "nonexistent-dir",
      "nonexistent-sub",
      "file.txt",
    );
    const result = await validatePath(nestedPath, allowedDirs);
    expect(result).toBe(path.resolve(nestedPath));
  });

  // 26. Path with special regex characters in name
  it("handles path with special regex characters", async () => {
    const specialFile = path.join(tmpDir, "file[1].txt");
    await fs.writeFile(specialFile, "regex");
    const result = await validatePath(specialFile, allowedDirs);
    expect(result).toBe(path.resolve(specialFile));
  });

  // 27. Path containing null byte in middle
  it("rejects path with null byte in the middle", async () => {
    await expect(
      validatePath(path.join(tmpDir, "file\0malicious.txt"), allowedDirs),
    ).rejects.toThrow();
  });

  // 28. Very long path
  it("handles very long paths", async () => {
    // Create a long but valid directory name
    const longSegment = "a".repeat(200);
    const longDir = path.join(tmpDir, longSegment);
    await fs.mkdir(longDir);
    const longFile = path.join(longDir, "file.txt");
    await fs.writeFile(longFile, "long");
    const result = await validatePath(longFile, allowedDirs);
    expect(result).toBe(path.resolve(longFile));
  });

  // 29. Allowed dir with trailing slash
  it("handles allowed dir with trailing slash", async () => {
    const allowedWithSlash = [tmpDir + "/"];
    const testFile = path.join(tmpDir, "test.txt");
    await fs.writeFile(testFile, "data");
    const result = await validatePath(testFile, allowedWithSlash);
    expect(result).toBe(path.resolve(testFile));
  });

  // 30. Concurrent validation calls
  it("handles concurrent validation calls without race conditions", async () => {
    const files: string[] = [];
    for (let i = 0; i < 10; i++) {
      const f = path.join(tmpDir, `concurrent-${i}.txt`);
      await fs.writeFile(f, `data-${i}`);
      files.push(f);
    }
    const results = await Promise.all(
      files.map((f) => validatePath(f, allowedDirs)),
    );
    for (let i = 0; i < files.length; i++) {
      expect(results[i]).toBe(path.resolve(files[i]));
    }
  });

  // Additional edge cases

  // 31. Path with mixed case (case-insensitive FS)
  it("handles paths on case-sensitive filesystems", async () => {
    const testFile = path.join(tmpDir, "MixedCase.txt");
    await fs.writeFile(testFile, "case");
    const result = await validatePath(testFile, allowedDirs);
    expect(result).toBe(path.resolve(testFile));
  });

  // 32. Null byte at end
  it("rejects path with null byte at the end", async () => {
    await expect(
      validatePath(path.join(tmpDir, "file.txt\0"), allowedDirs),
    ).rejects.toThrow();
  });

  // 33. Non-existent path in subdirectory that doesn't exist yet
  it("validates non-existent path in existing parent", async () => {
    const subDir = path.join(tmpDir, "subdir");
    await fs.mkdir(subDir);
    const nonExistent = path.join(subDir, "new-file.txt");
    const result = await validatePath(nonExistent, allowedDirs);
    expect(result).toBe(path.resolve(nonExistent));
  });

  // 34. Reject traversal via .. in non-existent path
  it("rejects non-existent path that escapes via ..", async () => {
    const escape = path.join(tmpDir, "subdir", "..", "..", "etc", "passwd");
    await expect(validatePath(escape, allowedDirs)).rejects.toThrow(
      "Access denied",
    );
  });

  // 35. Valid path with allowed dir as non-resolved (but real)
  it("works when allowed dir path is the real resolved path", async () => {
    const testFile = path.join(tmpDir, "test.txt");
    await fs.writeFile(testFile, "hello");
    const realTmpDir = await fs.realpath(tmpDir);
    const result = await validatePath(testFile, [realTmpDir]);
    expect(result).toBe(path.resolve(testFile));
  });
});

describe("isPathWithinAllowed", () => {
  it("returns true for path within allowed dir", () => {
    const allowed = ["/tmp/myapp"];
    expect(isPathWithinAllowed("/tmp/myapp/file.txt", allowed)).toBe(true);
  });

  it("returns false for path outside allowed dir", () => {
    const allowed = ["/tmp/myapp"];
    expect(isPathWithinAllowed("/etc/passwd", allowed)).toBe(false);
  });

  it("returns true for path exactly at allowed dir", () => {
    const allowed = ["/tmp/myapp"];
    expect(isPathWithinAllowed("/tmp/myapp", allowed)).toBe(true);
  });

  it("handles trailing slashes in allowed dirs", () => {
    const allowed = ["/tmp/myapp/"];
    expect(isPathWithinAllowed("/tmp/myapp/file.txt", allowed)).toBe(true);
  });

  it("handles trailing slash in path", () => {
    const allowed = ["/tmp/myapp"];
    expect(isPathWithinAllowed("/tmp/myapp/", allowed)).toBe(true);
  });

  it("returns false for empty allowed dirs", () => {
    expect(isPathWithinAllowed("/tmp/anything", [])).toBe(false);
  });

  it("matches against multiple allowed dirs", () => {
    const allowed = ["/tmp/a", "/tmp/b"];
    expect(isPathWithinAllowed("/tmp/b/file.txt", allowed)).toBe(true);
    expect(isPathWithinAllowed("/tmp/a/file.txt", allowed)).toBe(true);
    expect(isPathWithinAllowed("/tmp/c/file.txt", allowed)).toBe(false);
  });

  it("prevents prefix attacks (similar dir name)", () => {
    const allowed = ["/tmp/myapp"];
    // /tmp/myapp-secrets should NOT match /tmp/myapp
    expect(isPathWithinAllowed("/tmp/myapp-secrets/file.txt", allowed)).toBe(
      false,
    );
  });

  it("handles normalized paths", () => {
    const allowed = ["/tmp/myapp"];
    expect(isPathWithinAllowed("/tmp/myapp/sub/../file.txt", allowed)).toBe(
      true,
    );
  });
});
