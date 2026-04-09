import { describe, it, expect } from 'vitest';
import * as path from 'path';
import * as os from 'os';
import { normalizePath, expandHome } from '../src/utils/path-utils.js';

describe('normalizePath', () => {
  it('leaves simple absolute path unchanged', () => {
    const abs = path.resolve('/foo/bar');
    expect(normalizePath(abs)).toBe(abs);
  });

  it('resolves relative path to absolute', () => {
    const result = normalizePath('foo/bar');
    expect(path.isAbsolute(result)).toBe(true);
    expect(result.endsWith(path.join('foo', 'bar'))).toBe(true);
  });

  it('normalizes dot segments', () => {
    const result = normalizePath('/foo/./bar/./baz');
    expect(result).toBe(path.resolve('/foo/bar/baz'));
  });

  it('resolves double-dot segments', () => {
    const result = normalizePath('/foo/bar/../baz');
    expect(result).toBe(path.resolve('/foo/baz'));
  });

  it('converts backslashes to forward slashes (cross-platform)', () => {
    const result = normalizePath('foo\\bar\\baz');
    // Should not contain backslashes in the normalized portion
    expect(result.includes('\\')).toBe(false);
  });

  it('normalizes multiple consecutive slashes', () => {
    const result = normalizePath('/foo//bar///baz');
    expect(result).toBe(path.resolve('/foo/bar/baz'));
  });

  it('returns cwd for empty string', () => {
    const result = normalizePath('');
    expect(result).toBe(path.resolve());
  });
});

describe('expandHome', () => {
  it('expands ~/foo to home directory + /foo', () => {
    const result = expandHome('~/foo');
    expect(result).toBe(path.join(os.homedir(), 'foo'));
  });

  it('expands ~ alone to home directory', () => {
    const result = expandHome('~');
    expect(result).toBe(os.homedir());
  });

  it('leaves absolute path without ~ unchanged', () => {
    const abs = '/usr/local/bin';
    expect(expandHome(abs)).toBe(abs);
  });

  it('leaves relative path without ~ unchanged', () => {
    const rel = 'foo/bar';
    expect(expandHome(rel)).toBe(rel);
  });

  it('does NOT expand ~ in the middle of a path', () => {
    const p = '/foo~/bar';
    expect(expandHome(p)).toBe('/foo~/bar');
  });
});
