import { Controller, Delete, Get, HttpCode, Param, Query } from "@nestjs/common";
import { ACTIVE_STAGES, AgentQuery, repoKey, type AgentGrantDto, type BriefingDto } from "@hackops/shared";
import { currentSession } from "./auth";
import { ZodPipe } from "./common/zod.pipe";
import type { Prisma } from "./generated/prisma/client";
import { AGENT_TASK_INCLUDE, toAgentTaskDto } from "./mappers";
import { PrismaService } from "./prisma.service";

const DAY = 86_400_000;

/** The signed-in member; every route here sits behind the auth middleware. */
const me = () => currentSession()!;

/**
 * What a coding agent reads (phase 16): the open tasks it can take, and a briefing on what changed. Writes go through
 * the ordinary routes (tasks, claim, notes, team, stage), so their rules and the activity log stay in one place.
 */
@Controller("me")
export class AgentController {
  constructor(private readonly db: PrismaService) {}

  /**
   * My active hackathons. With a repo, only the ones whose project links that repo, unless none does: an agent in a
   * repo nobody linked still sees all my work rather than nothing.
   */
  private async myHackathons(repo?: string): Promise<Prisma.HackathonWhereInput> {
    const mine: Prisma.HackathonWhereInput = { stage: { in: [...ACTIVE_STAGES] }, assignments: { some: { memberId: me().memberId } } };
    const key = repo ? repoKey(repo) : null;
    if (!key) return mine;
    const linked: Prisma.HackathonWhereInput = { ...mine, project: { repoUrl: { contains: key, mode: "insensitive" } } };
    return (await this.db.hackathon.count({ where: linked })) ? linked : mine;
  }

  /** Tasks I can take: `todo`, every blocker done, and unassigned or already mine. Soonest due first. */
  private openTasks(hackathon: Prisma.HackathonWhereInput, take: number) {
    const memberId = me().memberId;
    return this.db.task.findMany({
      where: { hackathon, status: "todo", OR: [{ assigneeId: null }, { assigneeId: memberId }], blockedBy: { every: { status: "done" } } },
      include: AGENT_TASK_INCLUDE,
      orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { order: "asc" }],
      take,
    });
  }

  @Get("next-tasks")
  async nextTasks(@Query(new ZodPipe(AgentQuery)) q: AgentQuery) {
    return (await this.openTasks(await this.myHackathons(q.repo), 20)).map(toAgentTaskDto);
  }

  /**
   * What others did on my hackathons since this agent last asked (or the last day), what's open for me, and my tasks
   * due in the next 48 hours. Asking moves the agent's "last asked" to now.
   */
  @Get("briefing")
  async briefing(@Query(new ZodPipe(AgentQuery)) q: AgentQuery): Promise<BriefingDto> {
    const { memberId, grantId } = me();
    const now = new Date();
    const grant = grantId ? await this.db.agentGrant.findUnique({ where: { id: grantId }, select: { lastBriefedAt: true } }) : null;
    const since = grant?.lastBriefedAt ?? new Date(now.getTime() - DAY);
    const hackathon = await this.myHackathons(q.repo);

    const [changes, open, due] = await Promise.all([
      this.db.activity.findMany({
        where: { hackathon, createdAt: { gt: since }, OR: [{ memberId: null }, { memberId: { not: memberId } }] },
        include: { member: { select: { name: true } }, hackathon: { select: { id: true, title: true } } },
        orderBy: { createdAt: "asc" },
        take: 50,
      }),
      this.openTasks(hackathon, 10),
      this.db.task.findMany({
        where: { hackathon, assigneeId: memberId, status: { not: "done" }, dueAt: { lte: new Date(now.getTime() + 2 * DAY) } },
        include: AGENT_TASK_INCLUDE,
        orderBy: { dueAt: "asc" },
      }),
    ]);
    if (grantId) await this.db.agentGrant.update({ where: { id: grantId }, data: { lastBriefedAt: now } });

    return {
      since: since.toISOString(),
      changes: changes.map((a) => ({
        hackathon: a.hackathon, who: a.member?.name ?? null, kind: a.kind as "change" | "note", text: a.text, at: a.createdAt.toISOString(),
      })),
      openForMe: open.map(toAgentTaskDto),
      dueSoon: due.map(toAgentTaskDto),
    };
  }

  /** The coding agents I've connected (settings). */
  @Get("agents")
  async agents(): Promise<AgentGrantDto[]> {
    const grants = await this.db.agentGrant.findMany({
      where: { memberId: me().memberId },
      include: { client: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });
    return grants.map((g) => ({ id: g.id, name: g.client.name, connectedAt: g.createdAt.toISOString(), lastUsedAt: g.lastUsedAt.toISOString() }));
  }

  /** Disconnect one of my agents: its grant goes, and with it every token it holds. */
  @Delete("agents/:grantId")
  @HttpCode(204)
  async disconnect(@Param("grantId") grantId: string) {
    await this.db.agentGrant.deleteMany({ where: { id: grantId, memberId: me().memberId } });
  }
}
