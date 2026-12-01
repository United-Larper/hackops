#!/usr/bin/env node
import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { HackopsClient } from "./client";
import { createHackopsMcpServer } from "./server";

function checkBearer(req: IncomingMessage, expected: string | undefined): boolean {
  if (!expected) return true;
  const auth = req.headers.authorization ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function readJson(req: IncomingMessage, maxBytes = 1024 * 1024): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > maxBytes) {
        reject(new Error("Request body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve(undefined);
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify(body));
}

async function startStdio() {
  const server = createHackopsMcpServer(new HackopsClient());
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("HackOps MCP server running on stdio");
}

async function startHttp() {
  const host = process.env.MCP_HOST || "127.0.0.1";
  const port = Number(process.env.MCP_PORT || 4100);
  const authToken = process.env.MCP_AUTH_TOKEN?.trim() || undefined;
  const client = new HackopsClient();

  const httpServer = createServer(async (req, res) => {
    const path = (req.url ?? "/").split("?")[0];
    if (req.method === "GET" && path === "/health") {
      return sendJson(res, 200, { ok: true, service: "hackops-mcp" });
    }
    if (path !== "/mcp") {
      return sendJson(res, 404, { error: "Not found" });
    }
    if (!checkBearer(req, authToken)) {
      res.setHeader("www-authenticate", "Bearer");
      return sendJson(res, 401, { error: "Unauthorized" });
    }

    let body: unknown;
    if (req.method === "POST") {
      try {
        body = await readJson(req);
      } catch (err) {
        return sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" });
      }
    }

    const server = createHackopsMcpServer(client);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  });

  httpServer.listen(port, host, () => {
    console.error(`HackOps MCP server listening on http://${host}:${port}/mcp`);
  });
}

const useHttp = process.argv.includes("--http") || process.env.MCP_TRANSPORT === "http";
(useHttp ? startHttp() : startStdio()).catch((err) => {
  console.error("Fatal HackOps MCP error:", err);
  process.exit(1);
});
