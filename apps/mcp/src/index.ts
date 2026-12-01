#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { HackopsClient } from "./client";
import { createHackopsMcpServer } from "./server";

// Local development only: stdio against a local API, signed in with HACKOPS_TOKEN (a session token of your own).
// Teammates connect to the hosted endpoint instead, https://<site>/mcp, which the API serves and signs in to through
// the agent itself (docs/mcp-and-skills.md). No password ever goes in an environment variable.
async function main() {
  const server = createHackopsMcpServer(new HackopsClient());
  await server.connect(new StdioServerTransport());
  console.error("HackOps MCP server running on stdio");
}

main().catch((err) => {
  console.error("Fatal HackOps MCP error:", err);
  process.exit(1);
});
