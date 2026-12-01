import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import type { HackopsClient } from "./client";
import { createMcpHttpServer } from "./index";

const servers: ReturnType<typeof createMcpHttpServer>[] = [];

async function startTestServer(opts: { authToken?: string; requireAuth?: boolean }) {
  const s = createMcpHttpServer({} as HackopsClient, opts);
  servers.push(s);
  await new Promise<void>((resolve) => s.listen(0, "127.0.0.1", resolve));
  const { port } = s.address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise<void>((resolve) => s.close(() => resolve()))));
});

describe("MCP HTTP server", () => {
  it("returns 503 on /mcp when requireAuth is true and MCP_AUTH_TOKEN is missing", async () => {
    const base = await startTestServer({ requireAuth: true });
    const health = await fetch(`${base}/health`);
    expect(health.status).toBe(200);

    const res = await fetch(`${base}/mcp`, { method: "POST", body: "{}" });
    expect(res.status).toBe(503);
  });

  it("enforces Bearer auth and handles MCP initialize when authorized", async () => {
    const base = await startTestServer({ requireAuth: true, authToken: "secret-token-123" });

    const unauth = await fetch(`${base}/mcp`, { method: "POST", body: "{}" });
    expect(unauth.status).toBe(401);

    const wrong = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: { authorization: "Bearer nope" },
      body: "{}",
    });
    expect(wrong.status).toBe(401);

    const init = await fetch(`${base}/mcp`, {
      method: "POST",
      headers: {
        authorization: "Bearer secret-token-123",
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test", version: "0.1.0" },
        },
      }),
    });
    expect(init.status).toBe(200);
    const text = await init.text();
    expect(text).toContain("hackops");
  });
});
