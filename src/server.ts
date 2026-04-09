import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerTools } from "./tools/index.js";
import { FileServerContext } from "./types.js";

export function createServer(allowedDirectories: string[]): McpServer {
  const server = new McpServer({
    name: "fs-mcp",
    version: "0.1.0",
  });

  const context: FileServerContext = { allowedDirectories };
  registerTools(server, context);

  return server;
}
