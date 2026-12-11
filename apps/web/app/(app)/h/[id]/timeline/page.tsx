import { EmptyState } from "@/components/shell/page-header";
import { Icon } from "@/components/icon";
import { clockTime, countdown, isUrgent, sameDay, shortDate } from "@/lib/time";
import { getWorkspace } from "@/lib/workspace";

type Item = { at: string; label: string; detail?: string; kind: "event" | "task"; done?: boolean };

const EVENT: [key: "registrationClosesAt" | "startsAt" | "endsAt" | "submissionDueAt" | "judgingAt", label: string][] = [
  ["registrationClosesAt", "Registration closes"],
  ["startsAt", "Event starts"],
  ["endsAt", "Event ends"],
  ["submissionDueAt", "Submission due"],
  ["judgingAt", "Judging"],
];

export default async function TimelineTab({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = await getWorkspace(id);
  const items: Item[] = [
    ...EVENT.flatMap(([key, label]) => (h[key] ? [{ at: h[key], label, kind: "event" as const }] : [])),
    ...h.tasks.flatMap((t) =>
      t.dueAt ? [{ at: t.dueAt, label: t.title, detail: t.assignee?.name ?? "Unassigned", kind: "task" as const, done: t.status === "done" }] : [],
    ),
  ].sort((a, b) => a.at.localeCompare(b.at));

  if (!items.length) {
    return <EmptyState title="No dates yet">Event dates come from the listing; task due dates appear here once tasks have them.</EmptyState>;
  }

  const now = new Date();
  const nowAt = items.findIndex((i) => new Date(i.at) > now);
  const marker = nowAt === -1 ? items.length : nowAt;

  return (
    <section aria-labelledby="timeline-h" className="surface-card p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 id="timeline-h" className="font-display text-[17px] font-semibold text-text-primary">Event timeline · all times MYT</h2>
        <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-mono text-[11px] font-medium text-brand-primary">
          Now · {shortDate(now)} {clockTime(now)} MYT
        </span>
      </div>

      <ol aria-label="Timeline, Malaysia time" className="divide-y divide-border-default">
        {items.map((it, i) => (
          <Row key={`${it.kind}-${it.at}-${i}`} it={it} now={now} past={i < marker} showDay={i === 0 || !sameDay(new Date(items[i - 1].at), new Date(it.at))}>
            {i === marker && <NowRow now={now} />}
          </Row>
        ))}
        {marker === items.length && <NowRow now={now} />}
      </ol>
    </section>
  );
}

function NowRow({ now }: { now: Date }) {
  return (
    <li className="flex items-center gap-3 bg-urgency-critical-soft/60 px-3 py-2" aria-current="time">
      <span className="size-2.5 shrink-0 rounded-full bg-urgency-critical" aria-hidden />
      <span className="rounded-[4px] bg-urgency-critical px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-[0.04em] text-text-inverse uppercase">
        Now
      </span>
      <span suppressHydrationWarning className="font-mono text-[12px] font-medium text-urgency-critical tabular-nums">
        {shortDate(now)} · {clockTime(now)} MYT
      </span>
    </li>
  );
}

function Row({ it, now, past, showDay, children }: { it: Item; now: Date; past: boolean; showDay: boolean; children?: React.ReactNode }) {
  const urgent = !past && !it.done && isUrgent(it.at, now);
  return (
    <>
      {children}
      <li className={`grid grid-cols-[120px_minmax(0,1fr)_auto] items-center gap-x-4 px-3 py-3 sm:grid-cols-[160px_minmax(0,1fr)_auto] ${past ? "text-text-muted" : "text-text-primary"}`}>
        <div className="flex items-center gap-2.5">
          <span
            className={`size-2 shrink-0 rounded-full ${
              past || it.done ? "bg-check-pass" : urgent ? "bg-urgency-critical" : it.kind === "event" ? "bg-brand-primary" : "bg-border-strong"
            }`}
            aria-hidden
          />
          <span className="font-mono text-[12px] leading-tight tabular-nums">
            <span className={showDay ? "font-medium" : "text-text-muted"}>{shortDate(it.at)}</span>{" "}
            <span className={urgent ? "font-semibold text-urgency-critical" : ""}>{clockTime(it.at)}</span>
          </span>
        </div>

        <div className="min-w-0">
          <span className={`block truncate text-[14px] ${it.kind === "event" ? "font-semibold" : "font-medium"} ${it.done ? "line-through" : ""}`}>
            {it.label}
          </span>
          <span className="block text-[12px] text-text-muted">{it.kind === "event" ? "Event milestone" : `Task · ${it.detail}`}</span>
        </div>

        <div>
          {past || it.done ? (
            <Icon name="check" size={16} className="text-check-pass" label="Passed" />
          ) : (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                urgent ? "bg-urgency-critical text-text-inverse" : "bg-urgency-warning-soft text-urgency-warning"
              }`}
              suppressHydrationWarning
            >
              <Icon name={urgent ? "warning-circle" : "clock"} size={11} />
              In {countdown(it.at, now)}
            </span>
          )}
        </div>
      </li>
    </>
  );
}
