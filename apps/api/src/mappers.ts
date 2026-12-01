import {
  CATEGORIES,
  categoryRefs,
  phaseOf,
  trackFit,
  type PrizeTrack,
  regionOf,
  type ActivityDto,
  type AgentTaskDto,
  type HackathonDto,
  type MemberDto,
  type ProjectDto,
  type Stage,
  type TaskDto,
  type TaskStatus,
  type TeamDto,
  type WorkspaceDto,
} from "@hackops/shared";
import type { Prisma } from "./generated/prisma/client";

// Database rows → API DTOs. Dates become ISO strings; category slugs become { slug, name } from CATEGORIES.

/** Stored prize tracks; rows from before phase 10 have no "entering" mark. */
export const tracksOf = (j: Prisma.JsonValue): PrizeTrack[] =>
  (Array.isArray(j) ? (j as PrizeTrack[]) : []).map((t) => ({ ...t, entering: t.entering ?? false }));
const iso = (d: Date | null) => (d ? d.toISOString() : null);
const ref = (m: { id: string; name: string } | null) => (m ? { id: m.id, name: m.name } : null);

/** The owner is whoever is accountable in the hackathon's lineup. */
export const HACKATHON_INCLUDE = {
  assignments: { where: { accountable: true }, include: { member: { select: { id: true, name: true } } } },
} satisfies Prisma.HackathonInclude;
type HackathonRow = Prisma.HackathonGetPayload<{ include: typeof HACKATHON_INCLUDE }>;

export function toHackathonDto(h: HackathonRow): HackathonDto {
  const { assignments, ...row } = h;
  const categories = categoryRefs(h.categories);
  return {
    ...row,
    source: h.source as HackathonDto["source"],
    mode: h.mode as HackathonDto["mode"],
    stage: h.stage as Stage,
    phase: phaseOf(h.stage as Stage),
    result: h.result as HackathonDto["result"],
    region: regionOf(h),
    prizeTracks: tracksOf(h.prizeTracks),
    startsAt: iso(h.startsAt),
    endsAt: iso(h.endsAt),
    registrationClosesAt: iso(h.registrationClosesAt),
    submissionDueAt: iso(h.submissionDueAt),
    judgingAt: iso(h.judgingAt),
    owner: ref(assignments.find((a) => a.accountable)?.member ?? null),
    categories,
    createdAt: h.createdAt.toISOString(),
    updatedAt: h.updatedAt.toISOString(),
  };
}

export const TASK_INCLUDE = { assignee: true, blockedBy: { select: { id: true } } } satisfies Prisma.TaskInclude;

export const WORKSPACE_INCLUDE = {
  assignments: { include: { member: { select: { id: true, name: true } } } },
  tasks: { include: TASK_INCLUDE, orderBy: [{ order: "asc" }, { id: "asc" }] },
  project: true,
  activity: { include: { member: true }, orderBy: { createdAt: "desc" }, take: 50 },
} satisfies Prisma.HackathonInclude;
type WorkspaceRow = Prisma.HackathonGetPayload<{ include: typeof WORKSPACE_INCLUDE }>;

export function toTaskDto(t: Prisma.TaskGetPayload<{ include: typeof TASK_INCLUDE }>): TaskDto {
  return {
    id: t.id, title: t.title, status: t.status as TaskDto["status"], assignee: ref(t.assignee), dueAt: iso(t.dueAt), order: t.order,
    blockedBy: t.blockedBy.map((b) => b.id),
  };
}

export const AGENT_TASK_INCLUDE = {
  assignee: { select: { name: true } },
  hackathon: { select: { id: true, title: true } },
  blockedBy: { select: { id: true, title: true, status: true }, orderBy: { order: "asc" } },
} satisfies Prisma.TaskInclude;

/** Hand-picked, like the portfolio: see AgentTaskDto. */
export function toAgentTaskDto(t: Prisma.TaskGetPayload<{ include: typeof AGENT_TASK_INCLUDE }>): AgentTaskDto {
  return {
    id: t.id, title: t.title, status: t.status as TaskStatus, dueAt: iso(t.dueAt), assignee: t.assignee?.name ?? null,
    hackathon: { id: t.hackathon.id, title: t.hackathon.title },
    blockedBy: t.blockedBy.map((b) => ({ id: b.id, title: b.title, status: b.status as TaskStatus })),
  };
}

export function toActivityDto(a: Prisma.ActivityGetPayload<{ include: { member: true } }>): ActivityDto {
  return { id: a.id, kind: a.kind as ActivityDto["kind"], text: a.text, member: ref(a.member), createdAt: a.createdAt.toISOString() };
}

export function toProjectDto(p: Prisma.ProjectGetPayload<object>): ProjectDto {
  return p;
}

export function toWorkspaceDto(h: WorkspaceRow): WorkspaceDto {
  const base = toHackathonDto(h);
  const tech = h.project?.tech ?? [];
  const categoryWords = CATEGORIES.filter((c) => h.categories.includes(c.slug)).flatMap((c) => [c.name, ...c.keywords]);
  return {
    ...base,
    prizeTracks: base.prizeTracks.map((t) => ({ ...t, fit: trackFit(t, tech, categoryWords) })),
    assignments: h.assignments.map((a) => ({ member: { id: a.member.id, name: a.member.name }, role: a.role as never, accountable: a.accountable })),
    tasks: h.tasks.map(toTaskDto),
    project: h.project ? toProjectDto(h.project) : null,
    activity: h.activity.map(toActivityDto),
  };
}

export function toMemberDto(m: Prisma.MemberGetPayload<object>): MemberDto {
  return { ...m, preferredRoles: m.preferredRoles as MemberDto["preferredRoles"] };
}

export function toTeamDto(t: Prisma.TeamGetPayload<object>): TeamDto {
  return { name: t.name, pitch: t.pitch };
}


/** Sort key for "newest first": when the event ended, else its submission deadline, else its last edit. */
export const newest = (h: { endsAt: Date | null; submissionDueAt: Date | null; updatedAt: Date }) => (h.endsAt ?? h.submissionDueAt ?? h.updatedAt).getTime();
