import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { nextDeadline, progressOf, type WorkspaceDto } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { MatchClock } from "@/components/match-clock";
import { StageControl } from "@/components/workspace/stage-control";
import { Tabs } from "@/components/workspace/tabs";
import { STAGE_NAME } from "@/lib/stage";
import { clockTime, countdown, isUrgent, shortDate } from "@/lib/time";
import { getWorkspace, initials } from "@/lib/workspace";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getWorkspace((await params).id)).title };
}

const DUE: Record<string, string> = { registration: "Registration closes", submission: "Submission closes", judging: "Judging" };

export default async function WorkspaceLayout({ params, children }: Props & { children: ReactNode }) {
  const { id } = await params;
  const h = await getWorkspace(id);
  const closing = h.stage === "submitted" || h.stage === "results";
  const openTasks = h.tasks.filter((t) => t.status !== "done").length;
  const tabs = [
    { href: "", label: "Overview" },
    { href: "/tasks", label: "Tasks", dot: openTasks > 0 },
    { href: "/team", label: "Team & roles" },
    { href: "/timeline", label: "Timeline" },
    { href: "/activity", label: "Activity" },
    { href: "/links", label: "Links & submission", dot: h.stage === "building" },
    ...(closing ? [{ href: "/retro", label: "Retro" }] : []),
  ];

  const due = nextDeadline(h);
  const live = h.stage === "building" && due?.kind === "submission";

  return (
    <div className="flex flex-col gap-6">
      <section className="rail -mx-4 -mt-5 bg-bg-inverse px-4 pt-5 text-text-inverse sm:-mx-8 sm:px-8 lg:-mx-10 lg:-mt-8 lg:px-10 lg:pt-7">
        <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-inverse-muted">
          <Link href="/board" className="hover:text-text-inverse hover:underline">
            Board
          </Link>
          <Icon name="chevron-right" size={12} />
          <span>{STAGE_NAME[h.stage]}</span>
          <Icon name="chevron-right" size={12} />
          <span className="truncate text-text-inverse">{h.title}</span>
        </div>

        <div className="mt-4 flex flex-col gap-5 pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 flex-1">
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              {live && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-volt px-2.5 py-0.5 text-[11px] font-bold tracking-[0.04em] text-text-primary uppercase">
                  <span className="size-1.5 rounded-full bg-text-primary" aria-hidden />
                  Live · Build window
                </span>
              )}
              <StageControl id={h.id} title={h.title} stage={h.stage} decisionNote={h.decisionNote} />
              <Progress h={h} />
            </div>

            <h1 className="font-display text-[28px] leading-[34px] font-bold tracking-[-0.8px] text-text-inverse sm:text-[34px] sm:leading-[40px]">
              {h.title}
            </h1>

            <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-text-inverse-muted">
              {h.startsAt && (
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="calendar-blank" size={14} />
                  {shortDate(h.startsAt)}
                  {h.endsAt ? ` – ${shortDate(h.endsAt)}` : ""} · MYT
                </span>
              )}
              {h.organizer && (
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="flag" size={14} />
                  {h.organizer}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5">
                <Icon name="users-three" size={14} />
                {h.assignments.length} member{h.assignments.length === 1 ? "" : "s"}
                {h.owner ? (
                  <>
                    {" · "}
                    <span className="inline-flex items-center gap-1 text-text-inverse">
                      <span className="grid size-4 place-items-center rounded-full bg-brand-soft text-[9px] font-bold text-brand-primary" aria-hidden>
                        {initials(h.owner.name)}
                      </span>
                      {h.owner.name}
                    </span>
                  </>
                ) : (
                  <Link href={`/h/${h.id}/team`} className="text-brand-volt underline">
                    Assign owner
                  </Link>
                )}
              </span>
              {h.project && (
                <Link href={`/h/${h.id}/links`} className="inline-flex items-center gap-1.5 hover:text-text-inverse hover:underline">
                  <Icon name="folder-simple" size={14} />
                  Project: {h.project.name}
                </Link>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Deadline h={h} />
            <div className="flex flex-col gap-2">
              <Link
                href={`/h/${h.id}/links`}
                className={`btn btn-sm justify-start px-3 py-2 ${live ? "btn-live" : "bg-brand-primary text-text-inverse hover:bg-brand-hover"}`}
              >
                <Icon name="list-check" size={15} />
                Run submission check
              </Link>
              <a
                href={h.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-[8px] border border-border-inverse bg-bg-inverse-2 px-3 py-1.5 text-[12px] font-medium text-text-inverse hover:border-text-inverse-muted"
              >
                <Icon name="external" size={14} />
                Open event page
              </a>
            </div>
          </div>
        </div>

        <Tabs base={`/h/${h.id}`} tabs={tabs} tone="dark" />
      </section>

      <div>{children}</div>
    </div>
  );
}

function Deadline({ h }: { h: WorkspaceDto }) {
  const due = nextDeadline(h);
  if (!due) {
    return (
      <div className="rounded-[12px] border border-border-inverse bg-bg-inverse-2 px-4 py-3 text-[13px] text-text-inverse-muted">
        {h.stage === "results" ? <span className="font-display text-lg font-bold text-text-inverse">Full time</span> : "No deadline listed"}
      </div>
    );
  }
  if (h.stage === "building" && due.kind === "submission") {
    return (
      <div className="rounded-[14px] bg-urgency-critical px-5 py-3 text-center text-text-inverse">
        <p className="text-[10px] font-semibold tracking-[0.08em] uppercase opacity-90">Submission closes in</p>
        <div className="mt-0.5 [&_span]:hidden [&_time]:text-[28px] [&_time]:text-text-inverse">
          <MatchClock to={due.at} tone="dark" />
        </div>
        <p className="mt-0.5 font-mono text-[11px] opacity-90">
          {shortDate(due.at)} · {clockTime(due.at)} MYT
        </p>
      </div>
    );
  }
  const urgent = isUrgent(due.at);
  return (
    <div
      className={`rounded-[12px] border px-4 py-2.5 ${
        urgent ? "border-urgency-critical bg-urgency-critical text-text-inverse" : "border-border-inverse bg-bg-inverse-2 text-text-inverse"
      }`}
    >
      <p className="text-[10px] font-semibold tracking-[0.06em] uppercase opacity-80">{DUE[due.kind] ?? "Next deadline"}</p>
      <p className="mt-0.5 font-mono text-[20px] leading-6 font-semibold tabular-nums">{countdown(due.at)}</p>
      <p className="mt-0.5 font-mono text-[11px] opacity-80">
        {shortDate(due.at)} · {clockTime(due.at)} MYT
      </p>
    </div>
  );
}

function Progress({ h }: { h: WorkspaceDto }) {
  const p = progressOf(h.tasks);
  if (!p.total) return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border-inverse bg-bg-inverse-2 px-2.5 py-0.5 font-mono text-[11px] font-medium text-text-inverse-muted tabular-nums">
      {p.done}/{p.total} tasks
    </span>
  );
}
