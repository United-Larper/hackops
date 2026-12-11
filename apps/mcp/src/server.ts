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
  RESULTS,
  ROLES,
  StageInput,
  TASK_STATUSES,
  TaskInput,
  TaskPatch,
  findPossibleDuplicates,
  type DuplicateCandidate,
  type TaskDto,
  type WorkspaceDto,
} from "@hackops/shared";
import { HackopsApiError, HackopsClient } from "./client";

export { HackopsClient } from "./client";
import { inspectHackathonUrl } from "./scrape";

const isoDate = z.string().nullish().describe("ISO-8601 datetime string, e.g. 2026-12-15T23:59:00Z");

const jsonResult = (data: unknown, isError = false) => ({
  content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  ...(isError && { isError: true }),
});

/** Runs a tool body and turns any failure (a 409 "already taken", a 400, the API being down) into a readable error. */
const run = async (fn: () => Promise<unknown>) => {
  try {
    return jsonResult(await fn());
  } catch (err) {
    return jsonResult({ error: err instanceof Error ? err.message : String(err) }, true);
  }
};

const task = (t: TaskDto) => ({
  id: t.id, title: t.title, status: t.status, assignee: t.assignee?.name ?? null, assigneeId: t.assignee?.id ?? null, dueAt: t.dueAt, blockedBy: t.blockedBy,
});

/**
 * A hackathon as an agent needs it. Hand-picked like the portfolio: an agent's output ends up in commits, PRs and chat
 * logs, so no decision notes, retro text, results or member contact fields.
 */
const overview = (h: WorkspaceDto, workspaceUrl: string) => ({
  id: h.id,
  title: h.title,
  stage: h.stage,
  link: h.url,
  registrationClosesAt: h.registrationClosesAt,
  submissionDueAt: h.submissionDueAt,
  endsAt: h.endsAt,
  repoUrl: h.project?.repoUrl ?? null,
  team: h.assignments.map((a) => ({ memberId: a.member.id, name: a.member.name, role: a.role, accountable: a.accountable })),
  tasks: h.tasks.map(task),
  notes: h.activity.filter((a) => a.kind === "note").slice(0, 20).map((a) => ({ who: a.member?.name ?? null, text: a.text, at: a.createdAt })),
  workspaceUrl,
});

/** What add_hackathon and update_hackathon echo back: the event's public details, nothing the team wrote about it. */
const details = (h: WorkspaceDto) => ({
  id: h.id, title: h.title, url: h.url, organizer: h.organizer, mode: h.mode, city: h.city, country: h.country, stage: h.stage,
  startsAt: h.startsAt, endsAt: h.endsAt, registrationClosesAt: h.registrationClosesAt, submissionDueAt: h.submissionDueAt, judgingAt: h.judgingAt,
  prizeAmount: h.prizeAmount, prizeCurrency: h.prizeCurrency, teamSizeMax: h.teamSizeMax, eligibility: h.eligibility,
  prizeTracks: h.prizeTracks.map((t) => ({ name: t.name, sponsor: t.sponsor, prize: t.prize })), categories: h.categories.map((c) => c.slug),
});

const repo = z.string().max(500).optional().describe("This repo's git remote (`git remote get-url origin`), so HackOps can tell which hackathon it belongs to");

const prompt = (lines: string[]) => ({ messages: [{ role: "user" as const, content: { type: "text" as const, text: lines.join("\n") } }] });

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
          hackathon: details(created),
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
        return jsonResult({ updated: true, id: updated.id, workspaceUrl: client.workspaceUrl(updated.id), hackathon: details(updated) });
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

  // Working on a hackathon with teammates whose agents run at the same time (phase 16).

  server.registerTool(
    "briefing",
    {
      title: "Briefing: what changed on my hackathons",
      description:
        "Call at the start of a session and after finishing a task. Returns what teammates did since this agent last asked (task moves, handoff notes), tasks now open for me, and my tasks due in the next 48 hours.",
      inputSchema: { repo },
    },
    ({ repo }) => run(() => client.briefing(repo)),
  );

  server.registerTool(
    "next_tasks",
    {
      title: "Tasks I can take now",
      description:
        "Open tasks on my active hackathons that I can start: todo, every blocker done, and unassigned or already mine. Soonest due first. Claim one with claim_task before working on it.",
      inputSchema: { repo },
      annotations: { readOnlyHint: true },
    },
    ({ repo }) => run(() => client.nextTasks(repo)),
  );

  server.registerTool(
    "claim_task",
    {
      title: "Claim a task",
      description:
        "Take a task before working on it: sets it to doing and assigns it to me. If another agent got it first this fails with 'Already taken'; pick another from next_tasks.",
      inputSchema: { hackathonId: z.string().min(1), taskId: z.string().min(1) },
    },
    ({ hackathonId, taskId }) => run(() => client.claimTask(hackathonId, taskId)),
  );

  server.registerTool(
    "hackathon_overview",
    {
      title: "Hackathon overview",
      description:
        "One hackathon's deadlines, team (member ids and roles), every task with its blockers, and the latest handoff notes. Read the notes before starting a task.",
      inputSchema: { hackathonId: z.string().min(1) },
      annotations: { readOnlyHint: true },
    },
    ({ hackathonId }) => run(async () => overview(await client.getHackathon(hackathonId), client.workspaceUrl(hackathonId))),
  );

  server.registerTool(
    "update_task",
    {
      title: "Update a task",
      description:
        "Change a task: status (todo, doing, done), title, assignee, due date, or the tasks it waits on (blockedByIds is the full new list). Marking a task done opens the tasks waiting on it for everyone.",
      inputSchema: {
        hackathonId: z.string().min(1),
        taskId: z.string().min(1),
        status: z.enum(TASK_STATUSES).optional(),
        title: z.string().min(1).max(200).optional(),
        assigneeId: z.string().nullish().describe("A member id from hackathon_overview's team, or null to unassign"),
        dueAt: isoDate,
        blockedByIds: z.array(z.string()).max(50).optional(),
      },
    },
    ({ hackathonId, taskId, ...patch }) => run(async () => task(await client.updateTask(hackathonId, taskId, TaskPatch.parse(patch)))),
  );

  server.registerTool(
    "add_task",
    {
      title: "Add a task",
      description: "Add a task to a hackathon, optionally waiting on other tasks of the same hackathon (blockedByIds).",
      inputSchema: {
        hackathonId: z.string().min(1),
        title: z.string().min(1).max(200),
        assigneeId: z.string().nullish(),
        dueAt: isoDate,
        blockedByIds: z.array(z.string()).max(50).optional(),
      },
    },
    ({ hackathonId, ...input }) => run(async () => task(await client.addTask(hackathonId, TaskInput.parse(input)))),
  );

  server.registerTool(
    "post_note",
    {
      title: "Post a handoff note",
      description:
        "Leave a note on a hackathon for teammates and their agents: what's done, where it lives (commit or PR link), what it unblocks. Never include secrets, keys or personal details.",
      inputSchema: { hackathonId: z.string().min(1), text: z.string().min(1).max(4000) },
    },
    ({ hackathonId, text }) =>
      run(async () => {
        await client.postNote(hackathonId, text);
        return { posted: true };
      }),
  );

  server.registerTool(
    "list_members",
    {
      title: "List team members",
      description: "Members' ids, names, skills and preferred roles, for assigning tasks or setting a hackathon's team.",
      annotations: { readOnlyHint: true },
    },
    () => run(async () => (await client.listMembers()).map((m) => ({ id: m.id, name: m.name, skills: m.skills, preferredRoles: m.preferredRoles }))),
  );

  server.registerTool(
    "set_team",
    {
      title: "Set a hackathon's team",
      description: "Replace a hackathon's lineup. The member saving it must be in it, and becomes the accountable one.",
      inputSchema: {
        hackathonId: z.string().min(1),
        team: z.array(z.object({ memberId: z.string().min(1), role: z.enum(ROLES) })).max(20),
      },
    },
    ({ hackathonId, team }) => run(async () => overview(await client.setTeam(hackathonId, team), client.workspaceUrl(hackathonId)).team),
  );

  server.registerTool(
    "move_stage",
    {
      title: "Move a hackathon to another stage",
      description: "Move a hackathon along its lifecycle. Moving to registered adds the standard task list; moving to results needs a result.",
      inputSchema: {
        hackathonId: z.string().min(1),
        stage: z.enum(STAGES),
        result: z.enum(RESULTS).optional(),
        note: z.string().max(2000).optional(),
      },
    },
    ({ hackathonId, ...input }) =>
      run(async () => {
        const h = await client.moveStage(hackathonId, StageInput.parse(input));
        return { id: h.id, title: h.title, stage: h.stage, tasks: h.tasks.length };
      }),
  );

  // Skills, shipped as prompts: they arrive with the server in every connected agent, with nothing to install.

  server.registerPrompt(
    "start",
    {
      title: "Start a HackOps work session",
      description: "Catch up on what teammates did, pick an open task, claim it and start.",
      argsSchema: { focus: z.string().max(200).optional().describe("What you'd like to work on, if you know") },
    },
    ({ focus }) =>
      prompt([
        "I'm working on a hackathon project tracked in HackOps. Teammates' agents work on it at the same time.",
        "1. Run `git remote get-url origin` to get this repo's remote (skip it if there is none).",
        "2. Call the HackOps `briefing` tool with that repo. Tell me in a few lines what teammates did, what's newly open and what's due.",
        `3. Call \`next_tasks\` with the same repo. ${focus ? `Pick the task that best fits: ${focus}.` : "Suggest the best one to take next, or the top three if it's close."}`,
        "4. Claim it with `claim_task`. If it's already taken, someone just got there first: pick the next one.",
        "5. Call `hackathon_overview` for its hackathon, read the handoff notes for context, then start the work.",
      ]),
  );

  server.registerPrompt(
    "finish",
    {
      title: "Finish a HackOps task",
      description: "Mark the task done and leave a handoff note, so whoever was waiting on it can start.",
      argsSchema: { summary: z.string().max(1000).optional().describe("What you did, in your words") },
    },
    ({ summary }) =>
      prompt([
        "I've finished my HackOps task.",
        "1. Find it: the task in `doing` assigned to me (`hackathon_overview` if you don't know its id).",
        "2. Make sure the work is committed and pushed, and get the commit or pull request link.",
        "3. Call `update_task` with status `done`.",
        `4. Call \`post_note\` with a handoff of at most five lines: what's done${summary ? ` (${summary})` : ""}, the link, and what the next person needs to know. No secrets, keys or personal details.`,
        "5. Call `next_tasks` and tell me what's open now.",
      ]),
  );

  return server;
}
