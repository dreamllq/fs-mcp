import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import {
  readFileContent,
  readBinaryFileContent,
  writeFileContent,
  appendFileContent,
  headFile,
  tailFile,
} from '../src/utils/file-operations.js';

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'fo-test-'));
});

afterEach(async () => {
  await fs.rm(tmpDir, { recursive: true, force: true });
});

describe('readFileContent', () => {
  it('reads UTF-8 text correctly', async () => {
    const file = path.join(tmpDir, 'hello.txt');
    await fs.writeFile(file, 'Hello, World!', 'utf-8');
    const content = await readFileContent(file);
    expect(content).toBe('Hello, World!');
  });

  it('handles Unicode content', async () => {
    const file = path.join(tmpDir, 'unicode.txt');
    await fs.writeFile(file, '你好世界 🌍 こんにちは', 'utf-8');
    const content = await readFileContent(file);
    expect(content).toBe('你好世界 🌍 こんにちは');
  });

  it('throws for non-existent file', async () => {
    const file = path.join(tmpDir, 'nope.txt');
    await expect(readFileContent(file)).rejects.toThrow();
  });
});

describe('readBinaryFileContent', () => {
  it('returns base64 data', async () => {
    const file = path.join(tmpDir, 'test.bin');
    const buf = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    await fs.writeFile(file, buf);
    const result = await readBinaryFileContent(file);
    expect(result.data).toBe(buf.toString('base64'));
  });

  it('detects correct MIME type for .png', async () => {
    const file = path.join(tmpDir, 'image.png');
    await fs.writeFile(file, Buffer.from('fake'));
    const result = await readBinaryFileContent(file);
    expect(result.mimeType).toBe('image/png');
  });

  it('detects correct MIME type for .jpg', async () => {
    const file = path.join(tmpDir, 'photo.jpg');
    await fs.writeFile(file, Buffer.from('fake'));
    const result = await readBinaryFileContent(file);
    expect(result.mimeType).toBe('image/jpeg');
  });

  it('defaults to application/octet-stream', async () => {
    const file = path.join(tmpDir, 'data.xyz');
    await fs.writeFile(file, Buffer.from('fake'));
    const result = await readBinaryFileContent(file);
    expect(result.mimeType).toBe('application/octet-stream');
  });
});

describe('writeFileContent', () => {
  it('creates new file with content', async () => {
    const file = path.join(tmpDir, 'new.txt');
    await writeFileContent(file, 'fresh content');
    const content = await fs.readFile(file, 'utf-8');
    expect(content).toBe('fresh content');
  });

  it('overwrites existing file atomically', async () => {
    const file = path.join(tmpDir, 'overwrite.txt');
    await fs.writeFile(file, 'old content', 'utf-8');
    await writeFileContent(file, 'new content');
    const content = await fs.readFile(file, 'utf-8');
    expect(content).toBe('new content');
  });

  it('temp file cleaned up after success', async () => {
    const file = path.join(tmpDir, 'clean.txt');
    await writeFileContent(file, 'test');
    const entries = await fs.readdir(tmpDir);
    const tmpFiles = entries.filter(e => e.startsWith('.tmp-'));
    expect(tmpFiles).toHaveLength(0);
  });
});

describe('appendFileContent', () => {
  it('appends to existing file', async () => {
    const file = path.join(tmpDir, 'append.txt');
    await fs.writeFile(file, 'line1\n', 'utf-8');
    await appendFileContent(file, 'line2\n');
    const content = await fs.readFile(file, 'utf-8');
    expect(content).toBe('line1\nline2\n');
  });

  it('creates new file if does not exist', async () => {
    const file = path.join(tmpDir, 'new-append.txt');
    await appendFileContent(file, 'first line\n');
    const content = await fs.readFile(file, 'utf-8');
    expect(content).toBe('first line\n');
  });
});

describe('headFile', () => {
  const content = 'line1\nline2\nline3\nline4\nline5';

  it('returns first N lines', async () => {
    const file = path.join(tmpDir, 'head.txt');
    await fs.writeFile(file, content, 'utf-8');
    const result = await headFile(file, 3);
    expect(result).toBe('line1\nline2\nline3');
  });

  it('returns all lines if file has fewer than N', async () => {
    const file = path.join(tmpDir, 'head-short.txt');
    await fs.writeFile(file, 'a\nb', 'utf-8');
    const result = await headFile(file, 10);
    expect(result).toBe('a\nb');
  });
});

describe('tailFile', () => {
  const content = 'line1\nline2\nline3\nline4\nline5';

  it('returns last N lines', async () => {
    const file = path.join(tmpDir, 'tail.txt');
    await fs.writeFile(file, content, 'utf-8');
    const result = await tailFile(file, 3);
    expect(result).toBe('line3\nline4\nline5');
  });

  it('returns all lines if file has fewer than N', async () => {
    const file = path.join(tmpDir, 'tail-short.txt');
    await fs.writeFile(file, 'a\nb', 'utf-8');
    const result = await tailFile(file, 10);
    expect(result).toBe('a\nb');
  });
});
