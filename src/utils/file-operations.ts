import * as fs from 'fs/promises';
import * as path from 'path';
import * as crypto from 'crypto';

const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.json': 'application/json',
  '.xml': 'application/xml',
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.tar': 'application/x-tar',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.avi': 'video/x-msvideo',
  '.txt': 'text/plain',
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.ts': 'text/typescript',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
};

/** Detect MIME type from file extension */
function detectMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_MAP[ext] ?? 'application/octet-stream';
}

/** Read file content as UTF-8 text */
export async function readFileContent(filePath: string): Promise<string> {
  return fs.readFile(filePath, 'utf-8');
}

/** Read file as base64 and detect MIME type from extension */
export async function readBinaryFileContent(
  filePath: string,
): Promise<{ data: string; mimeType: string }> {
  const buffer = await fs.readFile(filePath);
  return {
    data: buffer.toString('base64'),
    mimeType: detectMimeType(filePath),
  };
}

/** Atomic write: write to temp file then rename (prevents partial writes) */
export async function writeFileContent(
  filePath: string,
  content: string,
): Promise<void> {
  const dir = path.dirname(filePath);
  const tmpFile = path.join(dir, `.tmp-${Date.now()}-${crypto.randomUUID()}`);
  try {
    await fs.writeFile(tmpFile, content, 'utf-8');
    await fs.rename(tmpFile, filePath);
  } catch (err) {
    // Clean up temp file on failure
    try {
      await fs.unlink(tmpFile);
    } catch {
      // Ignore cleanup errors
    }
    throw err;
  }
}

/** Append content to file (create if doesn't exist) */
export async function appendFileContent(
  filePath: string,
  content: string,
): Promise<void> {
  await fs.appendFile(filePath, content, 'utf-8');
}

/** Read first N lines of a file */
export async function headFile(
  filePath: string,
  lines: number,
): Promise<string> {
  const content = await fs.readFile(filePath, 'utf-8');
  const allLines = content.split('\n');
  return allLines.slice(0, lines).join('\n');
}

/** Read last N lines of a file */
export async function tailFile(
  filePath: string,
  lines: number,
): Promise<string> {
  const content = await fs.readFile(filePath, 'utf-8');
  const allLines = content.split('\n');
  return allLines.slice(-lines).join('\n');
}
