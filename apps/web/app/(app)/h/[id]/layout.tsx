import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { nextDeadline, progressOf, type WorkspaceDto } from "@hackops/shared";
import { MatchClock } from "@/components/match-clock";
import { PageHeader } from "@/components/shell/page-header";
import { StageControl } from "@/components/workspace/stage-control";
import { Tabs } from "@/components/workspace/tabs";
import { clockTime, countdown, isUrgent, shortDate } from "@/lib/time";
import { getWorkspace, initials } from "@/lib/workspace";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getWorkspace((await params).id)).title };
}

const DUE: Record<string, string> = { registration: "Registration closes", submission: "Submission due", judging: "Judging" };

export default async function WorkspaceLayout({ params, children }: Props & { children: ReactNode }) {
  const { id } = await params;
  const h = await getWorkspace(id);
  const closing = h.stage === "submitted" || h.stage === "results";
  const tabs = [
    { href: "", label: "Overview" },
    { href: "/tasks", label: "Tasks" },
    { href: "/team", label: "Team & roles" },
    { href: "/timeline", label: "Timeline" },
    { href: "/activity", label: "Activity" },
    { href: "/links", label: "Links & submission" },
    ...(closing ? [{ href: "/retro", label: "Retro" }] : []),
  ];

  return (
    <>
      <PageHeader title={h.title} action={<StageControl id={h.id} title={h.title} stage={h.stage} decisionNote={h.decisionNote} />} />
      <section aria-label="Status" className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Deadline h={h} />
        <Progress h={h} />
        <p className="flex items-center gap-2 text-sm md:ml-auto">
          {h.owner ? (
            <>
              <span className="grid size-7 place-items-center rounded-full bg-rail font-display text-xs font-bold text-rail-strong" aria-hidden>
                {initials(h.owner.name)}
              </span>
              <span className="font-medium">{h.owner.name}</span>
            </>
          ) : (
            <Link href={`/h/${h.id}/team`} className="text-muted underline hover:text-text">
              Unassigned
            </Link>
          )}
        </p>
      </section>
      <Tabs base={`/h/${h.id}`} tabs={tabs} />
      <div>{children}</div>
    </>
  );
}

function Deadline({ h }: { h: WorkspaceDto }) {
  const due = nextDeadline(h);
  if (!due) {
    return (
      <p className="text-sm text-muted">
        {h.stage === "results" ? <span className="font-display text-xl font-bold text-text">Full time</span> : "No deadline listed"}
      </p>
    );
  }
  if (h.stage === "building" && due.kind === "submission") return <MatchClock to={due.at} tone="light" />;
  return (
    <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
      <span className={`font-display text-2xl leading-none font-bold tabular-nums ${isUrgent(due.at) ? "text-live-text" : ""}`}>{countdown(due.at)}</span>
      <span className="text-[13px] text-muted">
        {DUE[due.kind]} · {shortDate(due.at)}, {clockTime(due.at)} MYT
      </span>
    </p>
  );
}

function Progress({ h }: { h: WorkspaceDto }) {
  const p = progressOf(h.tasks);
  if (!p.total) return null;
  return (
    <p className="text-[13px] text-muted">
      <span className="font-display text-xl font-bold text-text tabular-nums">{p.done}/{p.total}</span> tasks done
    </p>
  );
}
