import { createHash, randomBytes } from "node:crypto";
import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "./app.module";
import { PrismaService } from "./prisma.service";
import { signedIn, TESTER_PASSWORD } from "../test/auth";

// Phase 16: a coding agent connects through OAuth (the MCP SDK's router, our provider) and the member approves it.

let app: INestApplication;
let db: PrismaService;
let http: Awaited<ReturnType<typeof signedIn>>["http"];

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = await mod.createNestApplication().init();
  db = app.get(PrismaService);
});
afterAll(() => app.close());
beforeEach(async () => {
  await db.agentClient.deleteMany();
  http = (await signedIn(app, db)).http;
});

const REDIRECT = "http://127.0.0.1:53682/callback";
const raw = () => request(app.getHttpServer());
const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};
const token = (form: Record<string, string>) => raw().post("/token").type("form").send(form);

/** Register, authorize, approve as the tester: what Claude Code and the /connect page do. */
async function connect(state = "s1") {
  const reg = (await raw().post("/register").send({ client_name: "Claude Code", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" }).expect(201)).body;
  const { verifier, challenge } = pkce();
  const auth = await raw()
    .get("/authorize")
    .query({ response_type: "code", client_id: reg.client_id, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: "S256", state })
    .expect(302);
  const connectUrl = new URL(auth.headers.location);
  expect(connectUrl.pathname).toBe("/connect");
  const { redirect } = (await http()
    .post("/oauth/consent")
    .send({ clientId: reg.client_id, redirectUri: connectUrl.searchParams.get("redirect_uri"), codeChallenge: connectUrl.searchParams.get("code_challenge"), state })
    .expect(201)).body;
  const back = new URL(redirect);
  expect(back.searchParams.get("state")).toBe(state);
  return { clientId: reg.client_id as string, code: back.searchParams.get("code")!, verifier };
}

describe("connecting a coding agent", () => {
  it("advertises where to sign in, on a 401 from /mcp and in the metadata", async () => {
    const res = await raw().post("/mcp").send({}).expect(401);
    expect(res.headers["www-authenticate"]).toContain('resource_metadata="http://localhost:3200/.well-known/oauth-protected-resource/mcp"');
    const resource = (await raw().get("/.well-known/oauth-protected-resource/mcp").expect(200)).body;
    expect(resource).toMatchObject({ resource: "http://localhost:3200/mcp", authorization_servers: ["http://localhost:3200/"] });
    const server = (await raw().get("/.well-known/oauth-authorization-server").expect(200)).body;
    expect(server).toMatchObject({ token_endpoint: "http://localhost:3200/token", code_challenge_methods_supported: ["S256"] });
  });

  it("a member who says no sends the agent access_denied, with no code", async () => {
    const reg = (await raw().post("/register").send({ client_name: "Claude Code", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" }).expect(201)).body;
    const { redirect } = (await http()
      .post("/oauth/consent")
      .send({ clientId: reg.client_id, redirectUri: REDIRECT, codeChallenge: pkce().challenge, state: "s1", approve: false })
      .expect(201)).body;
    const back = new URL(redirect);
    expect(Object.fromEntries(back.searchParams)).toEqual({ state: "s1", error: "access_denied" });
    expect(await db.agentCode.count()).toBe(0);
  });

  it("refuses a redirect that isn't https or this computer", async () => {
    await raw().post("/register").send({ client_name: "x", redirect_uris: ["http://evil.example/cb"], token_endpoint_auth_method: "none" }).expect(400);
  });

  it("a code needs its PKCE verifier and works once; the token signs the agent in as the member", async () => {
    const { clientId, code, verifier } = await connect();
    const exchange = { grant_type: "authorization_code", client_id: clientId, code, redirect_uri: REDIRECT };
    await token({ ...exchange, code_verifier: pkce().verifier }).expect(400);
    const tokens = (await token({ ...exchange, code_verifier: verifier }).expect(200)).body;
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    await token({ ...exchange, code_verifier: verifier }).expect(400);

    await raw().get("/me/next-tasks").set("authorization", `Bearer ${tokens.access_token}`).expect(200);
    expect((await http().get("/me/agents").expect(200)).body).toEqual([expect.objectContaining({ name: "Claude Code" })]);
  });

  it("accepts long OAuth state tokens from cloud agents", async () => {
    await connect("x".repeat(1200));
  });

  it("refresh tokens rotate; using a replaced one again ends the agent's access", async () => {
    const { clientId, code, verifier } = await connect();
    const first = (await token({ grant_type: "authorization_code", client_id: clientId, code, code_verifier: verifier, redirect_uri: REDIRECT }).expect(200)).body;
    const refresh = (t: string) => token({ grant_type: "refresh_token", client_id: clientId, refresh_token: t });

    const second = (await refresh(first.refresh_token).expect(200)).body;
    await raw().get("/me/agents").set("authorization", `Bearer ${first.access_token}`).expect(401);
    await raw().get("/me/agents").set("authorization", `Bearer ${second.access_token}`).expect(200);

    await refresh(first.refresh_token).expect(400); // a copy of the old one turned up
    await refresh(second.refresh_token).expect(400);
    await raw().get("/me/agents").set("authorization", `Bearer ${second.access_token}`).expect(401);
  });

  it("changing your password disconnects your agents", async () => {
    const { clientId, code, verifier } = await connect();
    const t = (await token({ grant_type: "authorization_code", client_id: clientId, code, code_verifier: verifier, redirect_uri: REDIRECT }).expect(200)).body;
    await http().post("/auth/password").send({ current: TESTER_PASSWORD, next: "a brand new password" }).expect(204);
    await raw().get("/me/agents").set("authorization", `Bearer ${t.access_token}`).expect(401);
    await token({ grant_type: "refresh_token", client_id: clientId, refresh_token: t.refresh_token }).expect(400);
  });
});
