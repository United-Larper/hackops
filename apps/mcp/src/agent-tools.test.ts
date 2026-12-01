import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HackopsClient } from "./client";
import { createHackopsMcpServer } from "./server";

// The agent tools talk to the real HackopsClient; only fetch is faked, so the requests it sends are what's checked.

const fetchMock = vi.fn<typeof fetch>();
vi.stubGlobal("fetch", fetchMock);
afterEach(() => fetchMock.mockReset());

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function connect() {
  const server = createHackopsMcpServer(new HackopsClient({ apiUrl: "http://api", webUrl: "http://web", token: "agent-token" }));
  const client = new Client({ name: "test", version: "0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(b), client.connect(a)]);
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await client.callTool({ name, arguments: args });
    return { isError: r.isError, data: JSON.parse((r.content as { text: string }[])[0].text) };
  };
  return { client, call };
}

describe("agent tools", () => {
  it("send the member's own token, and a refused claim comes back as a readable error", async () => {
    const { call } = await connect();
    fetchMock.mockResolvedValueOnce(reply(409, { statusCode: 409, message: "Already taken by Aina" }));
    expect(await call("claim_task", { hackathonId: "h1", taskId: "t1" })).toEqual({ isError: true, data: { error: "Already taken by Aina" } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://api/hackathons/h1/tasks/t1/claim");
    expect(init).toMatchObject({ method: "POST", headers: expect.objectContaining({ authorization: "Bearer agent-token" }) });

    fetchMock.mockResolvedValueOnce(reply(200, []));
    await call("next_tasks", { repo: "git@github.com:team/app.git" });
    expect(fetchMock.mock.calls[1][0]).toBe("http://api/me/next-tasks?repo=git%40github.com%3Ateam%2Fapp.git");
  });

  it("hackathon_overview hands the agent only what it needs: no decision notes, retro, results or contact fields", async () => {
    const { call } = await connect();
    fetchMock.mockResolvedValueOnce(
      reply(200, {
        id: "h1", title: "KL AI Hack", stage: "building", url: "https://example.com", registrationClosesAt: null, submissionDueAt: null, endsAt: null,
        decisionNote: "PRIVATE decision", retroWentWell: "PRIVATE retro", retroToChange: "PRIVATE", result: null, resultNote: "PRIVATE result",
        project: { repoUrl: "https://github.com/team/app" },
        assignments: [{ member: { id: "m1", name: "Aina", email: "PRIVATE@example.com" }, role: "lead", accountable: true }],
        tasks: [{ id: "t1", title: "API", status: "todo", assignee: null, dueAt: null, order: 0, blockedBy: [] }],
        activity: [
          { id: "a1", kind: "note", text: "API is live", member: { id: "m1", name: "Aina" }, createdAt: "2026-12-01T00:00:00Z" },
          { id: "a2", kind: "change", text: "Stage: registered → building", member: null, createdAt: "2026-12-01T00:00:00Z" },
        ],
      }),
    );
    const { data } = await call("hackathon_overview", { hackathonId: "h1" });
    expect(JSON.stringify(data)).not.toContain("PRIVATE");
    expect(data).toMatchObject({
      repoUrl: "https://github.com/team/app",
      team: [{ memberId: "m1", name: "Aina", role: "lead", accountable: true }],
      tasks: [{ id: "t1", blockedBy: [] }],
      notes: [{ who: "Aina", text: "API is live" }],
    });
  });

  it("update_hackathon echoes the event's details, never what the team wrote about it", async () => {
    const { call } = await connect();
    fetchMock.mockResolvedValueOnce(
      reply(200, {
        id: "h1", title: "KL AI Hack", url: "https://example.com", stage: "registered", mode: "online", prizeTracks: [{ name: "Best AI", sponsor: null, prize: null, fit: "strong" }],
        categories: [{ slug: "ai-ml", name: "AI / ML" }], decisionNote: "PRIVATE decision", retroWentWell: "PRIVATE retro", resultNote: "PRIVATE result",
        assignments: [], tasks: [], activity: [{ id: "a1", kind: "note", text: "PRIVATE note", member: null, createdAt: "2026-12-01T00:00:00Z" }], project: null,
      }),
    );
    const { data } = await call("update_hackathon", { id: "h1", decisionNote: "Go" });
    expect(JSON.stringify(data)).not.toContain("PRIVATE");
    expect(data.hackathon).toMatchObject({ title: "KL AI Hack", prizeTracks: [{ name: "Best AI" }], categories: ["ai-ml"] });
  });

  it("ships the start and finish skills as prompts", async () => {
    const { client } = await connect();
    expect((await client.listPrompts()).prompts.map((p) => p.name)).toEqual(["start", "finish"]);
    const start = await client.getPrompt({ name: "start", arguments: { focus: "the UI" } });
    expect((start.messages[0].content as { text: string }).text).toContain("Pick the task that best fits: the UI.");
  });
});
