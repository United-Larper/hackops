import { Body, Controller, Delete, Get, MethodNotAllowedException, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { HackopsClient, createHackopsMcpServer } from "@hackops/mcp";
import { siteUrl } from "./auth";

/** The API as seen from inside this process. The tools call it over HTTP so every rule and the activity log stay in the routes. */
const selfUrl = () => process.env.API_SELF_URL ?? `http://127.0.0.1:${process.env.PORT ?? 4000}`;

/**
 * The hosted MCP endpoint (phase 16): https://<site>/mcp, rewritten here by the web app. The auth middleware has
 * already checked the agent's access token; the tools act with that same token, so the agent is its member.
 * Stateless, with JSON answers: no session to keep and no event stream, so it passes through the Next rewrite.
 * ponytail: the token is passed on to the API, which the MCP spec warns against for third-party APIs. Here the API is
 * this same server and issued the token; if the API is ever reachable directly, bind tokens to the /mcp resource.
 */
@Controller("mcp")
export class McpController {
  @Post()
  async handle(@Req() req: Request, @Res() res: Response, @Body() body: unknown) {
    const token = req.headers.authorization!.slice("Bearer ".length);
    const server = createHackopsMcpServer(new HackopsClient({ apiUrl: selfUrl(), webUrl: siteUrl(), token }));
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  }

  /** No server-sent stream and no sessions to end in stateless mode. */
  @Get()
  @Delete()
  notAllowed() {
    throw new MethodNotAllowedException("This MCP endpoint takes POST only");
  }
}
