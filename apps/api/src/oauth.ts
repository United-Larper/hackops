import { Body, Controller, Get, Injectable, NotFoundException, Param, Post, type NestMiddleware } from "@nestjs/common";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ConsentInput, type AgentClientDto } from "@hackops/shared";
import { mcpAuthRouter } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { redirectUriMatches } from "@modelcontextprotocol/sdk/server/auth/handlers/authorize.js";
import { InvalidClientMetadataError, InvalidGrantError, InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type { AuthorizationParams, OAuthServerProvider } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import type { OAuthRegisteredClientsStore } from "@modelcontextprotocol/sdk/server/auth/clients.js";
import type { OAuthClientInformationFull, OAuthTokenRevocationRequest, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import type { AuthInfo } from "@modelcontextprotocol/sdk/server/auth/types.js";
import { currentSession, newToken, sha256, siteUrl } from "./auth";
import { ZodPipe } from "./common/zod.pipe";
import { PrismaService } from "./prisma.service";

// Connecting a coding agent (phase 16). The MCP SDK's router serves the OAuth endpoints (metadata, /register,
// /authorize, /token, /revoke) and checks redirect URIs and PKCE; this file decides where things are stored and how a
// member approves. The router turns on open CORS for those endpoints: the accepted exception in AGENTS.md.

const ACCESS_SECONDS = 3600;
const REFRESH_DAYS = 30;
const CODE_MS = 5 * 60_000;
/** Registered agents that nobody approved within a day are deleted, so open registration can't fill the database. */
const UNUSED_CLIENT_MS = 86_400_000;

/** Loopback http (agents on this computer, any port) or https; nothing else may receive a code. */
function allowedRedirect(uri: string) {
  const u = new URL(uri);
  return u.protocol === "https:" || (u.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname));
}

function clientInfo(c: { id: string; name: string; redirectUris: string[]; createdAt: Date }): OAuthClientInformationFull {
  return {
    client_id: c.id,
    client_name: c.name,
    redirect_uris: c.redirectUris,
    client_id_issued_at: Math.floor(c.createdAt.getTime() / 1000),
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
  };
}

export class HackopsOAuthProvider implements OAuthServerProvider {
  constructor(private readonly db: PrismaService) {}

  readonly clientsStore: OAuthRegisteredClientsStore = {
    getClient: async (id) => {
      const c = await this.db.agentClient.findUnique({ where: { id } });
      return c ? clientInfo(c) : undefined;
    },
    /**
     * Every agent registers as a public client: PKCE is what protects the code. The SDK made a secret if the agent
     * asked for one; it's dropped, and the answer says `none`.
     * ponytail: public clients only. Upgrade: store a secret hash, if an agent the team uses insists on one.
     */
    registerClient: async (client) => {
      if (!client.redirect_uris.every((u) => allowedRedirect(String(u)))) {
        throw new InvalidClientMetadataError("Redirect URIs must be https, or http on 127.0.0.1 or localhost");
      }
      await this.db.agentClient.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - UNUSED_CLIENT_MS) }, grants: { none: {} } } });
      const c = await this.db.agentClient.create({
        data: {
          id: (client as { client_id?: string }).client_id ?? newToken(),
          name: (client.client_name ?? "A coding agent").slice(0, 100),
          redirectUris: client.redirect_uris.map(String),
        },
      });
      return clientInfo(c);
    },
  };

  /** The SDK checked the client, redirect URI and PKCE challenge; the member approves on the web app's /connect page. */
  async authorize(client: OAuthClientInformationFull, params: AuthorizationParams, res: Response) {
    const q = new URLSearchParams({ client_id: client.client_id, redirect_uri: params.redirectUri, code_challenge: params.codeChallenge });
    if (params.state) q.set("state", params.state);
    res.redirect(302, `${siteUrl()}/connect?${q}`);
  }

  private async code(client: OAuthClientInformationFull, code: string) {
    const row = await this.db.agentCode.findUnique({ where: { codeHash: sha256(code) } });
    if (!row || row.clientId !== client.client_id || row.expiresAt <= new Date()) throw new InvalidGrantError("That code isn't valid any more; connect again");
    return row;
  }

  async challengeForAuthorizationCode(client: OAuthClientInformationFull, code: string) {
    return (await this.code(client, code)).codeChallenge;
  }

  /** A code works once (the SDK checked the PKCE verifier against its challenge first). */
  async exchangeAuthorizationCode(client: OAuthClientInformationFull, code: string, _verifier?: string, redirectUri?: string): Promise<OAuthTokens> {
    const row = await this.code(client, code);
    if (redirectUri && redirectUri !== row.redirectUri) throw new InvalidGrantError("The redirect URI doesn't match the one the code was made for");
    const { count } = await this.db.agentCode.deleteMany({ where: { codeHash: row.codeHash } });
    if (count !== 1) throw new InvalidGrantError("That code was already used");
    const refresh = newToken();
    const grant = await this.db.agentGrant.create({
      data: { memberId: row.memberId, clientId: client.client_id, refreshHash: sha256(refresh), refreshExpiresAt: refreshExpiry() },
    });
    return this.tokens(grant.id, row.memberId, refresh);
  }

  /**
   * Refresh tokens rotate on every use. The one just replaced is remembered: if it comes back, someone has a copy, so
   * the grant ends and the agent has to connect again.
   */
  async exchangeRefreshToken(client: OAuthClientInformationFull, refreshToken: string): Promise<OAuthTokens> {
    const hash = sha256(refreshToken);
    const grant = await this.db.agentGrant.findUnique({ where: { refreshHash: hash } });
    if (!grant) {
      await this.db.agentGrant.deleteMany({ where: { previousRefreshHash: hash } });
      throw new InvalidGrantError("That refresh token isn't valid any more; connect again");
    }
    if (grant.clientId !== client.client_id || grant.refreshExpiresAt <= new Date()) throw new InvalidGrantError("That refresh token isn't valid any more; connect again");
    const next = newToken();
    // Only matches if nobody rotated it in between, so two refreshes at once can't both win.
    const { count } = await this.db.agentGrant.updateMany({
      where: { id: grant.id, refreshHash: hash },
      data: { refreshHash: sha256(next), previousRefreshHash: hash, refreshExpiresAt: refreshExpiry(), lastUsedAt: new Date() },
    });
    if (count !== 1) throw new InvalidGrantError("That refresh token was just used; connect again");
    await this.db.session.deleteMany({ where: { grantId: grant.id } }); // the old access token goes with it
    return this.tokens(grant.id, grant.memberId, next);
  }

  /** An access token is a session owned by the grant, so the ordinary auth middleware accepts it on /mcp. */
  private async tokens(grantId: string, memberId: string, refresh: string): Promise<OAuthTokens> {
    const access = newToken();
    await this.db.session.create({ data: { tokenHash: sha256(access), memberId, grantId, expiresAt: new Date(Date.now() + ACCESS_SECONDS * 1000) } });
    return { access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh };
  }

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const s = await this.db.session.findUnique({ where: { tokenHash: sha256(token) }, include: { grant: { select: { clientId: true } } } });
    if (!s?.grant || s.expiresAt <= new Date()) throw new InvalidTokenError("Token expired or unknown");
    return { token, clientId: s.grant.clientId, scopes: [], expiresAt: Math.floor(s.expiresAt.getTime() / 1000) };
  }

  /** An agent signing out: a refresh token ends its grant; an access token ends that one session. */
  async revokeToken(client: OAuthClientInformationFull, { token }: OAuthTokenRevocationRequest) {
    const hash = sha256(token);
    await this.db.agentGrant.deleteMany({ where: { refreshHash: hash, clientId: client.client_id } });
    await this.db.session.deleteMany({ where: { tokenHash: hash, grant: { clientId: client.client_id } } });
  }
}

const refreshExpiry = () => new Date(Date.now() + REFRESH_DAYS * 86_400_000);

/**
 * The browser's address for the SDK's rate limits, read the way sign-in reads it (apps/web/lib/actions.ts): behind
 * Next every request comes from 127.0.0.1, so the host's own header, or the last x-forwarded-for entry Next added.
 */
function clientAddress(req: Request): string {
  const named = process.env.CLIENT_ADDRESS_HEADER;
  const raw = named ? req.headers[named.toLowerCase()] : String(req.headers["x-forwarded-for"] ?? "").split(",").at(-1);
  return String(raw ?? "").trim() || req.ip || "unknown";
}

/** Serves the SDK's OAuth endpoints ahead of the auth middleware; any other path passes through. */
@Injectable()
export class OAuthMiddleware implements NestMiddleware {
  private readonly router: RequestHandler;

  constructor(db: PrismaService) {
    // The key is our own, not an IP the library parses, so its IP-format checks don't apply.
    const rateLimit = { keyGenerator: clientAddress, validate: false };
    this.router = mcpAuthRouter({
      provider: new HackopsOAuthProvider(db),
      issuerUrl: new URL(siteUrl()),
      resourceServerUrl: new URL(`${siteUrl()}/mcp`),
      resourceName: "HackOps",
      authorizationOptions: { rateLimit },
      tokenOptions: { rateLimit },
      clientRegistrationOptions: { rateLimit },
      revocationOptions: { rateLimit },
    });
  }

  /** Nest mounts middleware under a path pattern, which trims `req.url`; the router matches on the full path. */
  use(req: Request, res: Response, next: NextFunction) {
    const mounted = req.url;
    req.url = req.originalUrl;
    this.router(req, res, (err?: unknown) => {
      req.url = mounted;
      next(err);
    });
  }
}

/** The approval step, called by the web app's /connect page as the signed-in member. Not public. */
@Controller("oauth")
export class OAuthController {
  constructor(private readonly db: PrismaService) {}

  @Get("client/:id")
  async client(@Param("id") id: string): Promise<AgentClientDto> {
    const c = await this.db.agentClient.findUnique({ where: { id } });
    if (!c) throw new NotFoundException("This agent isn't registered; start connecting again from the agent");
    return { id: c.id, name: c.name, redirectUris: c.redirectUris };
  }

  /**
   * The member said yes (or no: the agent gets `access_denied`). Checks the redirect again against what the agent registered (the /connect link could be
   * hand-made), then makes a one-time code and answers with where to send the browser.
   */
  @Post("consent")
  async consent(@Body(new ZodPipe(ConsentInput)) body: ConsentInput): Promise<{ redirect: string }> {
    const c = await this.db.agentClient.findUnique({ where: { id: body.clientId } });
    if (!c || !c.redirectUris.some((r) => redirectUriMatches(body.redirectUri, r))) {
      throw new NotFoundException("This agent isn't registered for that address; start connecting again from the agent");
    }
    const to = new URL(body.redirectUri);
    if (body.state) to.searchParams.set("state", body.state);
    if (!body.approve) {
      to.searchParams.set("error", "access_denied");
      return { redirect: to.href };
    }
    await this.db.agentCode.deleteMany({ where: { expiresAt: { lte: new Date() } } });
    const code = newToken();
    await this.db.agentCode.create({
      data: {
        codeHash: sha256(code), clientId: c.id, memberId: currentSession()!.memberId,
        redirectUri: body.redirectUri, codeChallenge: body.codeChallenge, expiresAt: new Date(Date.now() + CODE_MS),
      },
    });
    to.searchParams.set("code", code);
    return { redirect: to.href };
  }
}
