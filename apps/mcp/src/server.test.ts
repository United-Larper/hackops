import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { HackathonDto, WorkspaceDto } from "@hackops/shared";
import { describe, expect, it } from "vitest";
import { HackopsClient } from "./client";
import { createHackopsMcpServer } from "./server";

describe("HackOps MCP server tools", () => {
  it("checks current DB for exact and possible duplicates before sending POST /hackathons", async () => {
    const dbRows: HackathonDto[] = [];
    let createCalls = 0;

    const fakeClient = {
      workspaceUrl: (id: string) => `http://localhost:3200/h/${id}`,
      listHackathons: async () => dbRows,
      createHackathon: async (input) => {
        createCalls++;
        const row: WorkspaceDto = {
          id: `h-${createCalls}`,
          title: input.title,
          url: input.url,
          source: input.source,
          sourceId: input.sourceId ?? null,
          organizer: input.organizer ?? null,
          mode: input.mode,
          city: input.city ?? null,
          country: input.country ?? null,
          startsAt: input.startsAt ? new Date(input.startsAt).toISOString() : null,
          endsAt: null,
          registrationClosesAt: null,
          submissionDueAt: input.submissionDueAt ? new Date(input.submissionDueAt).toISOString() : null,
          judgingAt: null,
          prizeAmount: input.prizeAmount ?? null,
          prizeCurrency: input.prizeCurrency ?? null,
          teamSizeMax: input.teamSizeMax ?? null,
          eligibility: input.eligibility ?? null,
          prizeTracks: [],
          stage: "discovered",
          phase: "initiation",
          result: null,
          resultNote: null,
          decisionNote: null,
          retroWentWell: null,
          retroToChange: null,
          projectId: null,
          region: "online",
          owner: null,
          categories: [{ slug: "ai-ml", name: "AI / ML" }],
          createdAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
          assignments: [],
          tasks: [],
          project: null,
          activity: [],
        };
        dbRows.push(row);
        return row;
      },
    } as HackopsClient;

    const server = createHackopsMcpServer(fakeClient);
    const client = new Client({ name: "test-client", version: "0.1.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    const cats = await client.callTool({ name: "list_categories", arguments: {} });
    const catList = JSON.parse((cats.content as { text: string }[])[0].text) as { slug: string }[];
    expect(catList.some((c) => c.slug === "ai-ml")).toBe(true);

    // 1. Fresh hackathon succeeds.
    const added = await client.callTool({
      name: "add_hackathon",
      arguments: {
        title: "Gemini Builders Hack",
        url: "https://example.com/gemini",
        mode: "online",
        prizeAmount: 10000,
        prizeCurrency: "USD",
        submissionDueAt: "2026-12-20T23:59:00Z",
      },
    });
    expect(JSON.parse((added.content as { text: string }[])[0].text)).toMatchObject({
      created: true,
      id: "h-1",
      workspaceUrl: "http://localhost:3200/h/h-1",
    });
    expect(createCalls).toBe(1);

    // 2. Exact URL duplicate (with tracking query param) is blocked BEFORE POST /hackathons.
    const exactDup = await client.callTool({
      name: "add_hackathon",
      arguments: {
        title: "Different Name",
        url: "https://www.example.com/gemini/?utm_source=x",
        mode: "online",
      },
    });
    expect(JSON.parse((exactDup.content as { text: string }[])[0].text)).toMatchObject({
      created: false,
      duplicate: true,
    });
    expect(createCalls).toBe(1);

    // 3. Similar title triggers needsConfirmation BEFORE POST /hackathons.
    const fuzzy = await client.callTool({
      name: "add_hackathon",
      arguments: {
        title: "Gemini Builders Hackathon 2026",
        url: "https://luma.com/gemini-builders",
        mode: "online",
      },
    });
    expect(JSON.parse((fuzzy.content as { text: string }[])[0].text)).toMatchObject({
      created: false,
      needsConfirmation: true,
    });
    expect(createCalls).toBe(1);

    // 4. Explicit check_duplicate_hackathon finds the possible match too.
    const check = await client.callTool({
      name: "check_duplicate_hackathon",
      arguments: { title: "Gemini Builders Hackathon 2026" },
    });
    expect(JSON.parse((check.content as { text: string }[])[0].text)).toMatchObject({
      checked: true,
      hasExactDuplicate: false,
      hasPossibleDuplicate: true,
    });

    // 5. Passing confirmNotDuplicate: true proceeds to POST /hackathons.
    const confirmed = await client.callTool({
      name: "add_hackathon",
      arguments: {
        title: "Gemini Builders Hackathon 2026",
        url: "https://luma.com/gemini-builders",
        mode: "online",
        confirmNotDuplicate: true,
      },
    });
    expect(JSON.parse((confirmed.content as { text: string }[])[0].text)).toMatchObject({
      created: true,
      id: "h-2",
    });
    expect(createCalls).toBe(2);

    await Promise.all([client.close(), server.close()]);
  });
});
