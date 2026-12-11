import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Param, Patch, Post, Put, Query, ServiceUnavailableException } from "@nestjs/common";
import {
  BOARD_STAGES,
  BoardQuery,
  type BoardDto,
  CATEGORIES,
  HackathonInput,
  HackathonPatch,
  HackathonQuery,
  NoteInput,
  PrizeTrackSchema,
  type PrizeTrack,
  type SubmissionCheckDto,
  type WinnersDto,
  StageInput,
  TaskInput,
  TaskPatch,
  TeamAssignmentsInput,
  categorise,
  findPossibleDuplicates,
  nextDeadline,
  progressOf,
  type Region,
} from "@hackops/shared";
import { ZodPipe } from "./common/zod.pipe";
import type { Prisma } from "./generated/prisma/client";
import { AGENT_TASK_INCLUDE, HACKATHON_INCLUDE, TASK_INCLUDE, WORKSPACE_INCLUDE, toAgentTaskDto, toHackathonDto, toTaskDto, toWorkspaceDto, tracksOf } from "./mappers";
import { PrismaService } from "./prisma.service";
import { currentSession } from "./auth";
import { changeStage, logActivity, type Tx } from "./stage";
import { cachedWinners, fetchDevpostTracks, pastWinners } from "./intel/past-winners";
import { SubmissionCheckService } from "./intel/submission-check";

const LABELS: Record<string, string> = {
  title: "title", url: "link", organizer: "organizer", mode: "format", city: "city", country: "country",
  startsAt: "start date", endsAt: "end date", registrationClosesAt: "registration deadline",
  submissionDueAt: "submission deadline", judgingAt: "judging date", prizeAmount: "prize", prizeCurrency: "prize currency",
  teamSizeMax: "team size", eligibility: "eligibility", prizeTracks: "prize tracks", categories: "categories",
  projectId: "linked project", decisionNote: "decision note", resultNote: "result note",
  retroWentWell: "retro", retroToChange: "retro",
};

function regionWhere(region?: Region): Prisma.HackathonWhereInput {
  if (region === "online") return { mode: "online" };
  if (region === "malaysia") return { mode: { not: "online" }, country: "Malaysia" };
  if (region === "overseas") return { mode: { not: "online" }, OR: [{ country: null }, { country: { not: "Malaysia" } }] };
  return {};
}

/**
 * Blockers must be tasks on the same hackathon, and can't make tasks wait on each other in a loop.
 * `taskId` is null for a new task: nothing can wait on it yet, so it can't close a loop.
 */
async function checkBlockers(tx: Tx, hackathonId: string, taskId: string | null, ids: string[]) {
  if (!ids.length) return;
  // ponytail: loads the hackathon's whole task graph; fine for the tens of tasks a hackathon has.
  const tasks = await tx.task.findMany({ where: { hackathonId }, select: { id: true, blockedBy: { select: { id: true } } } });
  const edges = new Map(tasks.map((t) => [t.id, t.blockedBy.map((b) => b.id)]));
  if (ids.some((b) => !edges.has(b))) throw new BadRequestException("A task can only wait on tasks of the same hackathon");
  if (!taskId) return;
  // Walk what the new blockers wait on; reaching this task means a loop.
  const seen = new Set<string>();
  const stack = [...ids];
  while (stack.length) {
    const next = stack.pop()!;
    if (next === taskId) throw new BadRequestException("That would make tasks wait on each other in a loop");
    if (seen.has(next)) continue;
    seen.add(next);
    stack.push(...(edges.get(next) ?? []));
  }
}

/** Where a hackathon came from is fixed once it's stored. */
function writeData(body: HackathonPatch) {
  const { source, sourceId, ...rest } = body;
  return rest;
}

@Controller("hackathons")
export class HackathonsController {
  constructor(
    private readonly db: PrismaService,
    private readonly checks: SubmissionCheckService,
  ) {}

  @Get()
  async list(@Query(new ZodPipe(HackathonQuery)) q: HackathonQuery) {
    const where: Prisma.HackathonWhereInput = {
      ...(q.stage && { stage: q.stage }),
      ...(q.category && { categories: { has: q.category } }),
      // Put q's OR inside AND so regionWhere("overseas")'s top-level OR cannot overwrite it.
      ...(q.q && {
        AND: [
          {
            OR: [
              { title: { contains: q.q, mode: "insensitive" } },
              { organizer: { contains: q.q, mode: "insensitive" } },
              { city: { contains: q.q, mode: "insensitive" } },
              { country: { contains: q.q, mode: "insensitive" } },
            ],
          },
        ],
      }),
      ...regionWhere(q.region),
    };
    const rows = await this.db.hackathon.findMany({ where, include: HACKATHON_INCLUDE, orderBy: { createdAt: "desc" } });
    const now = new Date();
    const next = (h: { registrationClosesAt: Date | null; submissionDueAt: Date | null }) => h.registrationClosesAt ?? h.submissionDueAt;
    // ponytail: deadline filters and sorting run in memory; fine for hundreds of rows, move to SQL past that.
    const kept = rows.filter((h) => {
      const n = next(h);
      if (q.open && n && n <= now) return false;
      if (q.closesWithin && (!n || n <= now || n.getTime() - now.getTime() > q.closesWithin * 86_400_000)) return false;
      return true;
    });
    const dtos = kept.map((h) => toHackathonDto(h));
    if (q.sort === "deadline") {
      const t = (d: (typeof dtos)[number]) => new Date(d.registrationClosesAt ?? d.submissionDueAt ?? "9999-12-31").getTime();
      dtos.sort((a, b) => t(a) - t(b));
    }
    return dtos;
  }

  @Get("board")
  async board(@Query(new ZodPipe(BoardQuery)) q: BoardQuery): Promise<BoardDto> {
    const stages = q.skipped ? [...BOARD_STAGES, "skipped" as const] : BOARD_STAGES;
    const where: Prisma.HackathonWhereInput = {
      stage: { in: [...stages] },
      ...(q.category && { categories: { has: q.category } }),
      ...(q.owner && { assignments: { some: { memberId: q.owner, accountable: true } } }),
      ...regionWhere(q.region),
      // Region and mode both constrain mode, so they combine with AND.
      ...(q.mode && { AND: [{ mode: { in: [q.mode, "hybrid"] } }] }),
    };
    const rows = await this.db.hackathon.findMany({
      where,
      include: { ...HACKATHON_INCLUDE, tasks: { select: { status: true } } },
      orderBy: { updatedAt: "desc" },
    });
    const now = new Date();
    const week = now.getTime() + 7 * 86_400_000;
    const board = Object.fromEntries(stages.map((s) => [s, []])) as unknown as BoardDto;
    for (const { tasks, ...h } of rows) {
      const card = { ...toHackathonDto(h), progress: progressOf(tasks), nextDeadline: nextDeadline({ ...h, stage: h.stage as never }, now) };
      if (q.week && (!card.nextDeadline || new Date(card.nextDeadline.at).getTime() > week)) continue;
      board[card.stage as keyof BoardDto]!.push(card);
    }
    return board;
  }

  /** Past-winner briefs already fetched, by organizer. Discover reads this; it never starts a fetch. */
  @Get("winners")
  winnersCached(): Record<string, WinnersDto["brief"]> {
    return cachedWinners();
  }

  /** "What wins here": past Devpost editions by the same organizer. The first call per organizer fetches (up to a minute). */
  @Get(":id/winners")
  async winners(@Param("id") id: string): Promise<WinnersDto> {
    const h = await this.db.hackathon.findUniqueOrThrow({ where: { id }, select: { source: true, organizer: true } });
    if (h.source !== "devpost" || !h.organizer) return { organizer: h.organizer, brief: null };
    try {
      return { organizer: h.organizer, brief: await pastWinners(h.organizer) };
    } catch (e) {
      throw new ServiceUnavailableException(`Devpost didn't answer: ${e instanceof Error ? e.message : e}`);
    }
  }

  /** Adds the event's Devpost prize tracks. Tracks already there (same name) keep their text and "entering" mark. */
  @Post(":id/tracks/import")
  @HttpCode(200)
  async importTracks(@Param("id") id: string) {
    const h = await this.db.hackathon.findUniqueOrThrow({ where: { id }, select: { source: true, url: true, prizeTracks: true } });
    if (h.source !== "devpost") throw new BadRequestException("Only Devpost events list prize tracks to import; add them by hand.");
    let scraped: Awaited<ReturnType<typeof fetchDevpostTracks>>;
    try {
      scraped = await fetchDevpostTracks(h.url);
    } catch (e) {
      throw new ServiceUnavailableException(`Devpost didn't answer: ${e instanceof Error ? e.message : e}`);
    }
    const current = tracksOf(h.prizeTracks);
    const known = new Set(current.map((t) => t.name.toLowerCase()));
    // Scraped text is untrusted: each track goes through the same schema as a typed one.
    const added = scraped
      .map((t) => PrizeTrackSchema.safeParse(t))
      .flatMap((r) => (r.success && !known.has(r.data.name.toLowerCase()) ? [r.data] : []));
    const tracks: PrizeTrack[] = [...current, ...added].slice(0, 50);
    await this.db.$transaction(async (tx) => {
      await tx.hackathon.update({ where: { id }, data: { prizeTracks: tracks } });
      await logActivity(tx, id, added.length ? `Imported ${added.length} prize track${added.length === 1 ? "" : "s"} from Devpost` : "Checked Devpost: no new prize tracks");
    });
    return this.get(id);
  }

  /** The pre-submission check, run now. */
  @Get(":id/check")
  check(@Param("id") id: string): Promise<SubmissionCheckDto> {
    return this.checks.run(id);
  }

  @Get(":id")
  async get(@Param("id") id: string) {
    const row = await this.db.hackathon.findUniqueOrThrow({ where: { id }, include: WORKSPACE_INCLUDE });
    return toWorkspaceDto(row);
  }

  @Post()
  async create(@Body(new ZodPipe(HackathonInput)) body: HackathonInput) {
    const sourceId = body.sourceId || null;
    const known = await this.db.hackathon.findMany({
      select: { id: true, title: true, url: true, source: true, sourceId: true, startsAt: true },
    });
    const exact = findPossibleDuplicates(known, { ...body, sourceId }).find((m) => m.confidence === "exact");
    if (exact) {
      throw new ConflictException({
        statusCode: 409,
        message: `Already tracked as "${exact.existing.title}"`,
        id: exact.existing.id,
        reasons: exact.reasons,
      });
    }
    const categories = body.categories.length
      ? body.categories
      : categorise([body.title, body.organizer ?? "", body.eligibility ?? ""].join(" "), CATEGORIES);

    const created = await this.db.$transaction(async (tx) => {
      const h = await tx.hackathon.create({ data: { ...body, sourceId, categories } });
      await logActivity(tx, h.id, "Added hackathon");
      return h;
    });
    return this.get(created.id);
  }

  @Patch(":id")
  async update(@Param("id") id: string, @Body(new ZodPipe(HackathonPatch)) body: HackathonPatch) {
    const changed = [...new Set(Object.keys(body).map((k) => LABELS[k]).filter(Boolean))];
    await this.db.$transaction(async (tx) => {
      await tx.hackathon.update({ where: { id }, data: writeData(body) });
      if (changed.length) await logActivity(tx, id, `Updated ${changed.join(", ")}`);
    });
    return this.get(id);
  }

  @Post(":id/stage")
  @HttpCode(200)
  async stage(@Param("id") id: string, @Body(new ZodPipe(StageInput)) body: StageInput) {
    await changeStage(this.db, id, body);
    return this.get(id);
  }

  @Post(":id/tasks")
  async addTask(@Param("id") id: string, @Body(new ZodPipe(TaskInput)) body: TaskInput) {
    const { blockedByIds, ...fields } = body;
    return this.db.$transaction(async (tx) => {
      await checkBlockers(tx, id, null, blockedByIds);
      const order = await tx.task.count({ where: { hackathonId: id } }); // new tasks go last; only the template sets order otherwise
      const task = await tx.task.create({
        data: { ...fields, order, hackathonId: id, blockedBy: { connect: blockedByIds.map((b) => ({ id: b })) } },
        include: TASK_INCLUDE,
      });
      await logActivity(tx, id, `Task added: ${task.title}`);
      return toTaskDto(task);
    });
  }

  @Patch(":id/tasks/:taskId")
  async updateTask(@Param("id") id: string, @Param("taskId") taskId: string, @Body(new ZodPipe(TaskPatch)) body: TaskPatch) {
    const { blockedByIds, ...fields } = body;
    return this.db.$transaction(async (tx) => {
      const before = await tx.task.findUniqueOrThrow({ where: { id: taskId, hackathonId: id } });
      if (blockedByIds) await checkBlockers(tx, id, taskId, blockedByIds);
      const task = await tx.task.update({
        where: { id: taskId },
        data: { ...fields, ...(blockedByIds && { blockedBy: { set: blockedByIds.map((b) => ({ id: b })) } }) },
        include: TASK_INCLUDE,
      });
      if (body.status && body.status !== before.status) await logActivity(tx, id, `Task "${task.title}" moved to ${body.status}`);
      else await logActivity(tx, id, `Task "${task.title}" updated`);
      return toTaskDto(task);
    });
  }

  /**
   * Take a task: `todo` → `doing`, assigned to me. For coding agents picking from the open pool (GET /me/next-tasks).
   * The update only matches a task that is still `todo` and unassigned or mine, in one statement, so of two agents
   * claiming at once exactly one wins and the other gets 409.
   */
  @Post(":id/tasks/:taskId/claim")
  @HttpCode(200)
  async claim(@Param("id") id: string, @Param("taskId") taskId: string) {
    const me = currentSession()!.memberId; // the auth middleware guarantees a session here
    return this.db.$transaction(async (tx) => {
      const task = await tx.task.findUniqueOrThrow({
        where: { id: taskId, hackathonId: id },
        include: {
          assignee: { select: { name: true } },
          blockedBy: { select: { title: true, status: true } },
          hackathon: { select: { assignments: { where: { memberId: me }, select: { memberId: true } } } },
        },
      });
      if (!task.hackathon.assignments.length) throw new ForbiddenException("You're not on this hackathon's team");
      const waiting = task.blockedBy.filter((b) => b.status !== "done");
      if (waiting.length) throw new ConflictException(`Still waiting on: ${waiting.map((b) => b.title).join(", ")}`);
      const { count } = await tx.task.updateMany({
        where: { id: taskId, status: "todo", OR: [{ assigneeId: null }, { assigneeId: me }] },
        data: { status: "doing", assigneeId: me },
      });
      if (count !== 1) throw new ConflictException(task.status === "done" ? "That task is already done" : `Already taken${task.assignee ? ` by ${task.assignee.name}` : ""}`);
      await logActivity(tx, id, `Task "${task.title}" claimed`);
      return toAgentTaskDto(await tx.task.findUniqueOrThrow({ where: { id: taskId }, include: AGENT_TASK_INCLUDE }));
    });
  }

  @Delete(":id/tasks/:taskId")
  @HttpCode(204)
  async removeTask(@Param("id") id: string, @Param("taskId") taskId: string) {
    await this.db.$transaction(async (tx) => {
      const task = await tx.task.delete({ where: { id: taskId, hackathonId: id } });
      await logActivity(tx, id, `Task removed: ${task.title}`);
    });
  }

  @Put(":id/team")
  async setTeam(@Param("id") id: string, @Body(new ZodPipe(TeamAssignmentsInput)) body: TeamAssignmentsInput) {
    // Whoever saves the lineup is accountable for it, so they have to be in it.
    const me = currentSession()?.memberId;
    if (body.length && !body.some((a) => a.memberId === me)) throw new BadRequestException("Add yourself to the team: whoever saves it is accountable.");
    const team = body.map((a) => ({ ...a, accountable: a.memberId === me }));
    await this.db.$transaction(async (tx) => {
      await tx.hackathon.findUniqueOrThrow({ where: { id } });
      await tx.assignment.deleteMany({ where: { hackathonId: id } });
      await tx.assignment.createMany({ data: team.map((a) => ({ ...a, hackathonId: id })) });
      const members = await tx.member.findMany({ where: { id: { in: team.map((a) => a.memberId) } } });
      const name = (mid: string) => members.find((m) => m.id === mid)?.name ?? "Unknown";
      const summary = team.map((a) => `${name(a.memberId)} (${a.role}${a.accountable ? ", accountable" : ""})`).join(", ");
      await logActivity(tx, id, body.length ? `Team set: ${summary}` : "Team cleared");
    });
    return this.get(id);
  }

  @Post(":id/notes")
  async addNote(@Param("id") id: string, @Body(new ZodPipe(NoteInput)) body: NoteInput) {
    await this.db.$transaction(async (tx) => {
      await tx.hackathon.findUniqueOrThrow({ where: { id } });
      await logActivity(tx, id, body.text, "note");
    });
    return this.get(id);
  }
}
