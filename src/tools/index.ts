import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { FileServerContext } from "../types.js";

import { registerReadFileTool } from "./read-file.js";
import { registerReadBinaryFileTool } from "./read-binary-file.js";
import { registerReadMultipleFilesTool } from "./read-multiple-files.js";
import { registerWriteFileTool } from "./write-file.js";
import { registerAppendFileTool } from "./append-file.js";
import { registerEditFileTool } from "./edit-file.js";
import { registerListDirectoryTool } from "./list-directory.js";
import { registerDirectoryTreeTool } from "./directory-tree.js";
import { registerCreateDirectoryTool } from "./create-directory.js";
import { registerDeleteDirectoryTool } from "./delete-directory.js";
import { registerDeleteFileTool } from "./delete-file.js";
import { registerMoveFileTool } from "./move-file.js";
import { registerCopyFileTool } from "./copy-file.js";
import { registerSearchFilesTool } from "./search-files.js";
import { registerSearchContentTool } from "./search-content.js";
import { registerGetFileInfoTool } from "./get-file-info.js";

export function registerTools(
  server: McpServer,
  context: FileServerContext,
): void {
  // Ping
  server.registerTool(
    "ping",
    {
      title: "Ping",
      description: "检查 fs-mcp 服务是否可用",
      inputSchema: undefined,
      annotations: { readOnlyHint: true },
    },
    async () => ({
      content: [{ type: "text" as const, text: "pong" }],
    }),
  );

  // List allowed directories
  server.registerTool(
    "list_allowed_directories",
    {
      title: "List Allowed Directories",
      description:
        "Returns the list of allowed directories configured for this server.",
      inputSchema: undefined,
      annotations: { readOnlyHint: true },
    },
    async () => ({
      content: [
        {
          type: "text" as const,
          text: context.allowedDirectories.join("\n"),
        },
      ],
    }),
  );

  // File operations
  registerReadFileTool(server, context);
  registerReadBinaryFileTool(server, context);
  registerReadMultipleFilesTool(server, context);
  registerWriteFileTool(server, context);
  registerAppendFileTool(server, context);
  registerEditFileTool(server, context);

  // Directory operations
  registerListDirectoryTool(server, context);
  registerDirectoryTreeTool(server, context);
  registerCreateDirectoryTool(server, context);
  registerDeleteDirectoryTool(server, context);

  // File management
  registerDeleteFileTool(server, context);
  registerMoveFileTool(server, context);
  registerCopyFileTool(server, context);

  // Search
  registerSearchFilesTool(server, context);
  registerSearchContentTool(server, context);

  // File info
  registerGetFileInfoTool(server, context);
}
