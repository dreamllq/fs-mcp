#!/usr/bin/env node

import { createServer } from "./server.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

function getAllowedDirectories(): string[] {
  const cliArgs = process.argv.slice(2);
  if (cliArgs.length > 0) {
    return cliArgs;
  }

  const envDirs = process.env.ALLOWED_DIRS;
  if (envDirs) {
    return envDirs.split(",").map((d) => d.trim()).filter(Boolean);
  }

  return [];
}

async function main() {
  const allowedDirectories = getAllowedDirectories();
  const server = createServer(allowedDirectories);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});
