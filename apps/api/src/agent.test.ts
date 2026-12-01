import { Test } from "@nestjs/testing";
import type { INestApplication } from "@nestjs/common";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "./app.module";
import { newToken, sha256 } from "./auth";
import { PrismaService } from "./prisma.service";
import { TESTER } from "../test/auth";

// Phase 16: what coding agents do. One test per rule: the claim race, blockers, loops, the briefing.

let app: INestApplication;
let db: PrismaService;

beforeAll(async () => {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = await mod.createNestApplication().init();
  db = app.get(PrismaService);
});
afterAll(() => app.close());

let h: string;
beforeEach(async () => {
  await db.agentClient.deleteMany();
  await db.activity.deleteMany();
  await db.task.deleteMany();
  await db.assignment.deleteMany();
  await db.hackathon.deleteMany();
  await db.project.deleteMany();
  await db.member.deleteMany({ where: { id: { not: TESTER } } });
  await db.member.createMany({ data: [{ id: "m1", name: "Aina" }, { id: "m2", name: "Wei Jie" }] });
  h = (await db.hackathon.create({ data: { source: "demo", title: "KL AI Hack", url: "https://example.com/kl", mode: "online", stage: "building" } })).id;
  await db.assignment.createMany({ data: ["m1", "m2"].map((memberId) => ({ hackathonId: h, memberId, role: "developer" })) });
});

/** A client signed in as `memberId`; with `grantId`, as that member's connected agent. */
const as = async (memberId: string, grantId?: string) => {
  const token = newToken();
  await db.session.create({ data: { tokenHash: sha256(token), memberId, grantId, expiresAt: new Date(Date.now() + 86_400_000) } });
  return () => request.agent(app.getHttpServer()).set("authorization", `Bearer ${token}`);
};
/** The token of a member's connected agent, as the OAuth flow would issue it. */
const agentToken = async (memberId: string) => {
  const client = await db.agentClient.create({ data: { id: `c-${memberId}`, name: "Claude Code", redirectUris: ["http://127.0.0.1/callback"] } });
  const grant = await db.agentGrant.create({ data: { memberId, clientId: client.id, refreshHash: `r-${memberId}`, refreshExpiresAt: new Date(Date.now() + 86_400_000) } });
  const token = newToken();
  await db.session.create({ data: { tokenHash: sha256(token), memberId, grantId: grant.id, expiresAt: new Date(Date.now() + 3_600_000) } });
  return token;
};

const task = async (title: string, blockedByIds: string[] = []) =>
  (await (await as("m1"))().post(`/hackathons/${h}/tasks`).send({ title, blockedByIds }).expect(201)).body as { id: string };

describe("coding agents", () => {
  it("two agents claiming one task at once: exactly one gets it", async () => {
    const t = await task("Auth API");
    const [aina, weiJie] = [await as("m1"), await as("m2")];
    const results = await Promise.all([aina().post(`/hackathons/${h}/tasks/${t.id}/claim`), weiJie().post(`/hackathons/${h}/tasks/${t.id}/claim`)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const winner = results.find((r) => r.status === 200)!.body;
    expect(winner).toMatchObject({ status: "doing", assignee: expect.stringMatching(/Aina|Wei Jie/) });
    expect(await db.task.findUniqueOrThrow({ where: { id: t.id } })).toMatchObject({ status: "doing" });
  });

  it("a blocked task isn't offered or claimable until every blocker is done", async () => {
    const api = await task("API");
    const ui = await task("UI", [api.id]);
    const weiJie = await as("m2");
    const titles = async () => (await weiJie().get("/me/next-tasks").expect(200)).body.map((t: { title: string }) => t.title);

    expect(await titles()).toEqual(["API"]);
    await weiJie().post(`/hackathons/${h}/tasks/${ui.id}/claim`).expect(409);
    await weiJie().patch(`/hackathons/${h}/tasks/${api.id}`).send({ status: "done" }).expect(200);
    expect(await titles()).toEqual(["UI"]);
    await weiJie().post(`/hackathons/${h}/tasks/${ui.id}/claim`).expect(200);
  });

  it("refuses blockers that would make tasks wait on each other in a loop", async () => {
    const a = await task("A");
    const b = await task("B", [a.id]);
    const aina = await as("m1");
    await aina().patch(`/hackathons/${h}/tasks/${a.id}`).send({ blockedByIds: [b.id] }).expect(400);
    await aina().patch(`/hackathons/${h}/tasks/${a.id}`).send({ blockedByIds: [a.id] }).expect(400);
  });

  it("the briefing shows what others did since the agent last asked, never its own member's changes", async () => {
    const client = await db.agentClient.create({ data: { id: "c1", name: "Claude Code", redirectUris: ["http://127.0.0.1/callback"] } });
    const grant = await db.agentGrant.create({
      data: { memberId: "m2", clientId: client.id, refreshHash: "r", refreshExpiresAt: new Date(Date.now() + 86_400_000), lastBriefedAt: new Date() },
    });
    const agent = await as("m2", grant.id);
    await (await as("m1"))().post(`/hackathons/${h}/notes`).send({ text: "API is live at /v1" }).expect(201);
    await agent().post(`/hackathons/${h}/notes`).send({ text: "Starting on the UI" }).expect(201);

    const first = (await agent().get("/me/briefing").expect(200)).body;
    expect(first.changes).toEqual([expect.objectContaining({ who: "Aina", kind: "note", text: "API is live at /v1" })]);
    expect((await agent().get("/me/briefing").expect(200)).body.changes).toEqual([]);
  });

  it("an agent working through /mcp acts as its own member", async () => {
    const server = await app.listen(0, "127.0.0.1");
    const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    process.env.API_SELF_URL = base;
    const t = await task("Pitch deck");
    const mcp = new Client({ name: "test", version: "0" });
    await mcp.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${await agentToken("m2")}` } } }));

    const tools = (await mcp.listTools()).tools.map((x) => x.name);
    expect(tools).toEqual(expect.arrayContaining(["briefing", "next_tasks", "claim_task", "update_task", "post_note"]));
    const claimed = await mcp.callTool({ name: "claim_task", arguments: { hackathonId: h, taskId: t.id } });
    expect(claimed.isError).toBeFalsy();
    const log = await db.activity.findFirstOrThrow({ where: { text: 'Task "Pitch deck" claimed' }, include: { member: true } });
    expect(log.member?.name).toBe("Wei Jie");
    await mcp.close();
  });
});
