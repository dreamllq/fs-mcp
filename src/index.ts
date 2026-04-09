#!/usr/bin/env node

import { randomUUID } from "crypto";
import express from "express";
import { createServer } from "./server.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

function parseArgs(): {
  transport: "http" | "stdio";
  port: number;
  host: string;
  allowedDirs: string[];
} {
  const args = process.argv.slice(2);
  let transport: "http" | "stdio" = "http";
  let port = 3000;
  let host = "127.0.0.1";
  const allowedDirs: string[] = [];

  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--transport" && args[i + 1]) {
      transport = args[i + 1] === "stdio" ? "stdio" : "http";
      i++;
    } else if (args[i] === "--port" && args[i + 1]) {
      port = parseInt(args[i + 1], 10);
      i++;
    } else if (args[i] === "--host" && args[i + 1]) {
      host = args[i + 1];
      i++;
    } else if (!args[i].startsWith("--")) {
      allowedDirs.push(args[i]);
    }
  }

  // Fall back to env var if no CLI dirs
  if (allowedDirs.length === 0) {
    const envDirs = process.env.ALLOWED_DIRS;
    if (envDirs) {
      allowedDirs.push(...envDirs.split(",").map((d) => d.trim()).filter(Boolean));
    }
  }

  return { transport, port, host, allowedDirs };
}

async function startHttpServer(allowedDirs: string[], host: string, port: number) {
  const app = express();
  app.use(express.json());

  // Multi-session management: each client gets its own transport + server
  const sessions = new Map<string, StreamableHTTPServerTransport>();

  const handleRequest = async (req: express.Request, res: express.Response) => {
    const sessionId = req.headers["mcp-session-id"] as string | undefined;
    let transport: StreamableHTTPServerTransport;

    if (sessionId && sessions.has(sessionId)) {
      // Existing session
      transport = sessions.get(sessionId)!;
    } else if (!sessionId && req.method === "POST") {
      // New session - create transport + server
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => {
          sessions.set(id, transport);
        },
        onsessionclosed: (id) => {
          sessions.delete(id);
        },
      });
      const server = createServer(allowedDirs);
      await server.connect(transport);
    } else {
      // Invalid session ID or GET/DELETE without session
      res.status(400).json({ error: "Invalid or missing session ID" });
      return;
    }

    await transport.handleRequest(req as any, res as any, req.body);
  };

  app.post("/mcp", handleRequest);
  app.get("/mcp", handleRequest);
  app.delete("/mcp", handleRequest);

  app.listen(port, host, () => {
    console.log(`fs-mcp server (HTTP) listening on http://${host}:${port}/mcp`);
    if (allowedDirs.length > 0) {
      console.log(`Allowed directories: ${allowedDirs.join(", ")}`);
    } else {
      console.warn("WARNING: No allowed directories configured. All file operations will be blocked.");
    }
  });
}

async function startStdioServer(allowedDirs: string[]) {
  const { StdioServerTransport } = await import("@modelcontextprotocol/sdk/server/stdio.js");
  const server = createServer(allowedDirs);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

async function main() {
  const { transport, port, host, allowedDirs } = parseArgs();

  if (transport === "stdio") {
    await startStdioServer(allowedDirs);
  } else {
    await startHttpServer(allowedDirs, host, port);
  }
}

main().catch((error) => {
  console.error("Fatal error in main():", error);
  process.exit(1);
});
