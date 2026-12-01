import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  CATEGORIES,
  HackathonInput,
  HackathonPatch,
  MODES,
  PrizeTrackSchema,
  REGIONS,
  SOURCES,
  STAGES,
  findPossibleDuplicates,
  type DuplicateCandidate,
} from "@hackops/shared";
import { HackopsApiError, HackopsClient } from "./client";
import { inspectHackathonUrl } from "./scrape";

const isoDate = z.string().nullish().describe("ISO-8601 datetime string, e.g. 2026-12-15T23:59:00Z");

const jsonResult = (data: unknown, isError = false) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  ...(isError && { isError: true }),
});

async function checkDbDuplicates(client: HackopsClient, candidate: Partial<DuplicateCandidate>) {
  const existing = await client.listHackathons();
  const matches = findPossibleDuplicates(existing, candidate).map((m) => ({
    id: m.existing.id,
    title: m.existing.title,
    url: m.existing.url,
    stage: m.existing.stage,
    startsAt: m.existing.startsAt,
    confidence: m.confidence,
    reasons: m.reasons,
    workspaceUrl: client.workspaceUrl(m.existing.id),
  }));
  return {
    checked: true as const,
    hasExactDuplicate: matches.some((m) => m.confidence === "exact"),
    hasPossibleDuplicate: matches.some((m) => m.confidence === "possible"),
    matches,
  };
}

export function createHackopsMcpServer(client = new HackopsClient()): McpServer {
  const server = new McpServer({ name: "hackops", version: "0.1.0" });

  server.registerTool(
    "inspect_hackathon_url",
    {
      title: "Inspect hackathon URL",
      description:
        "Fetch a public hackathon URL, extract metadata + clean page text, and check the current HackOps DB for possible duplicates before adding. Review duplicateCheck and extractedText before calling add_hackathon.",
      inputSchema: {
        url: z.string().url().describe("Public http(s) URL of the hackathon page"),
      },
      annotations: { readOnlyHint: true, openWorldHint: true },
    },
    async ({ url }) => {
      try {
        const preview = await inspectHackathonUrl(url);
        let duplicateCheck:
          | Awaited<ReturnType<typeof checkDbDuplicates>>
          | { checked: false; error: string };
        try {
          duplicateCheck = await checkDbDuplicates(client, {
            title: preview.title ?? undefined,
            url: preview.url,
            source: preview.source,
            sourceId: preview.sourceId,
            startsAt: preview.startsAt,
          });
        } catch (err) {
          duplicateCheck = { checked: false, error: err instanceof Error ? err.message : String(err) };
        }
        return jsonResult({ ...preview, duplicateCheck });
      } catch (err) {
        return jsonResult({ error: err instanceof Error ? err.message : String(err) }, true);
      }
    },
  );

  server.registerTool(
    "check_duplicate_hackathon",
    {
      title: "Check HackOps DB for duplicates",
      description:
        "Check the current HackOps database for exact or possible duplicate hackathons (by URL, sourceId, title, or start date) before adding a new hackathon.",
      inputSchema: {
        title: z.string().max(200).optional().describe("Hackathon title"),
        url: z.string().url().max(2000).optional().describe("Hackathon URL"),
        source: z.enum(SOURCES).optional(),
        sourceId: z.string().max(200).nullish(),
        startsAt: isoDate.describe("Start date ISO-8601 datetime"),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      try {
        return jsonResult(await checkDbDuplicates(client, args));
      } catch (err) {
        return jsonResult({ error: err instanceof Error ? err.message : String(err) }, true);
      }
    },
  );

  server.registerTool(
    "add_hackathon",
    {
      title: "Add hackathon to HackOps",
      description:
        "Check the current HackOps DB for duplicates first, then create a new hackathon in HackOps (POST /hackathons). Refuses exact duplicates and pauses on possible fuzzy duplicates unless confirmNotDuplicate is true.",
      inputSchema: {
        title: z.string().min(1).max(200).describe("Hackathon name"),
        url: z.string().url().max(2000).describe("Official hackathon URL"),
        source: z.enum(SOURCES).default("my-list").describe("devpost, mlh, or my-list (default for other sites)"),
        sourceId: z.string().max(200).nullish().describe("Stable ID from source (e.g. Devpost numeric ID)"),
        organizer: z.string().max(200).nullish().describe("Organizing company, university, or community"),
        mode: z.enum(MODES).describe("online, in_person, or hybrid"),
        city: z.string().max(100).nullish().describe("City for in-person/hybrid events"),
        country: z.string().max(100).nullish().describe("Country name (e.g. Malaysia, Singapore)"),
        startsAt: isoDate.describe("Event start ISO-8601 datetime"),
        endsAt: isoDate.describe("Event end ISO-8601 datetime"),
        registrationClosesAt: isoDate.describe("Registration deadline ISO-8601 datetime"),
        submissionDueAt: isoDate.describe("Project submission deadline ISO-8601 datetime"),
        judgingAt: isoDate.describe("Judging / demo day ISO-8601 datetime"),
        prizeAmount: z.number().int().min(0).nullish().describe("Total prize pool as an integer (e.g. 10000)"),
        prizeCurrency: z.string().length(3).nullish().describe("3-letter ISO currency code (e.g. USD, MYR, SGD, EUR)"),
        teamSizeMax: z.number().int().min(1).max(50).nullish().describe("Maximum team size"),
        eligibility: z.string().max(4000).nullish().describe("Who can join, requirements, notes"),
        prizeTracks: z.array(PrizeTrackSchema).max(50).default([]).describe("Specific prize tracks / sponsor bounties"),
        categories: z
          .array(z.string())
          .max(20)
          .default([])
          .describe(`Category slugs (${CATEGORIES.map((c) => c.slug).join(", ")}). Leave empty to auto-categorise.`),
        confirmNotDuplicate: z
          .boolean()
          .default(false)
          .describe("Set true only after reviewing possible fuzzy matches and confirming this is a separate hackathon."),
      },
    },
    async ({ confirmNotDuplicate, ...args }) => {
      try {
        const parsed = HackathonInput.parse(args);
        const dup = await checkDbDuplicates(client, parsed);
        if (dup.hasExactDuplicate) {
          const first = dup.matches[0];
          return jsonResult({
            created: false,
            duplicate: true,
            message: `Already tracked in HackOps as "${first.title}" (${first.reasons.join(", ")}).`,
            matches: dup.matches,
          });
        }
        if (dup.hasPossibleDuplicate && !confirmNotDuplicate) {
          return jsonResult({
            created: false,
            needsConfirmation: true,
            message:
              "Possible duplicate(s) found in HackOps DB. Review matches with the user or call add_hackathon again with confirmNotDuplicate: true if this is a distinct event.",
            matches: dup.matches,
          });
        }

        const created = await client.createHackathon(parsed);
        return jsonResult({
          created: true,
          id: created.id,
          title: created.title,
          stage: created.stage,
          workspaceUrl: client.workspaceUrl(created.id),
          hackathon: created,
        });
      } catch (err) {
        if (err instanceof HackopsApiError && err.status === 409) {
          const existingId = (err.body as { id?: string } | null)?.id;
          return jsonResult({
            created: false,
            duplicate: true,
            message: err.message,
            ...(existingId && { id: existingId, workspaceUrl: client.workspaceUrl(existingId) }),
          });
        }
        return jsonResult(
          { error: err instanceof Error ? err.message : String(err), ...(err instanceof HackopsApiError && { details: err.body }) },
          true,
        );
      }
    },
  );

  server.registerTool(
    "update_hackathon",
    {
      title: "Update hackathon in HackOps",
      description: "Patch fields on an existing hackathon (PATCH /hackathons/:id), such as deadlines, prize pool, tracks, or notes.",
      inputSchema: {
        id: z.string().min(1).describe("Hackathon ID"),
        title: z.string().min(1).max(200).optional(),
        url: z.string().url().max(2000).optional(),
        organizer: z.string().max(200).nullish(),
        mode: z.enum(MODES).optional(),
        city: z.string().max(100).nullish(),
        country: z.string().max(100).nullish(),
        startsAt: isoDate,
        endsAt: isoDate,
        registrationClosesAt: isoDate,
        submissionDueAt: isoDate,
        judgingAt: isoDate,
        prizeAmount: z.number().int().min(0).nullish(),
        prizeCurrency: z.string().length(3).nullish(),
        teamSizeMax: z.number().int().min(1).max(50).nullish(),
        eligibility: z.string().max(4000).nullish(),
        prizeTracks: z.array(PrizeTrackSchema).max(50).optional(),
        categories: z.array(z.string()).max(20).optional(),
        decisionNote: z.string().max(2000).nullish(),
      },
    },
    async ({ id, ...rest }) => {
      try {
        const patch = HackathonPatch.parse(rest);
        const updated = await client.updateHackathon(id, patch);
        return jsonResult({ updated: true, id: updated.id, workspaceUrl: client.workspaceUrl(updated.id), hackathon: updated });
      } catch (err) {
        return jsonResult({ error: err instanceof Error ? err.message : String(err) }, true);
      }
    },
  );

  server.registerTool(
    "list_hackathons",
    {
      title: "List hackathons in HackOps",
      description: "Search or list hackathons currently stored in HackOps to check for duplicates or find an ID.",
      inputSchema: {
        q: z.string().max(200).optional().describe("Search query matching title, organizer, city, or country"),
        stage: z.enum(STAGES).optional(),
        region: z.enum(REGIONS).optional(),
        open: z.boolean().optional().describe("Only include hackathons whose next deadline hasn't passed"),
      },
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      try {
        const items = await client.listHackathons(args);
        return jsonResult(
          items.map((h) => ({
            id: h.id,
            title: h.title,
            url: h.url,
            stage: h.stage,
            mode: h.mode,
            prizeAmount: h.prizeAmount,
            prizeCurrency: h.prizeCurrency,
            registrationClosesAt: h.registrationClosesAt,
            submissionDueAt: h.submissionDueAt,
            workspaceUrl: client.workspaceUrl(h.id),
          })),
        );
      } catch (err) {
        return jsonResult({ error: err instanceof Error ? err.message : String(err) }, true);
      }
    },
  );

  server.registerTool(
    "list_categories",
    {
      title: "List HackOps category slugs",
      description: "Return valid category slugs and names accepted by add_hackathon and update_hackathon.",
      annotations: { readOnlyHint: true },
    },
    async () => jsonResult(CATEGORIES.map((c) => ({ slug: c.slug, name: c.name }))),
  );

  return server;
}
