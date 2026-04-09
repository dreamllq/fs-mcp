import * as path from 'path';
import * as os from 'os';

export function normalizePath(filePath: string): string {
  const forwardSlashed = filePath.replace(/\\/g, '/');
  return path.resolve(forwardSlashed);
}

export function expandHome(filePath: string): string {
  if (filePath === '~' || filePath.startsWith('~/')) {
    return path.join(os.homedir(), filePath.slice(1));
  }
  return filePath;
}
