import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { progressOf } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { RESULT_META } from "@/lib/stage";
import { money } from "@/lib/format";
import { clockTime, countdown, isUrgent, shortDate } from "@/lib/time";
import { getWorkspace, initials } from "@/lib/workspace";
import { PrizeTracks } from "./tracks";
import { Winners, WinnersLoading } from "./winners";

const MODE: Record<string, string> = { online: "Online", in_person: "In person", hybrid: "Hybrid" };
const when = (d: string | null) => (d ? `${shortDate(d)} · ${clockTime(d)} MYT` : null);

export default async function Overview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = await getWorkspace(id);
  const place = h.mode === "online" ? null : [h.city, h.country].filter(Boolean).join(", ") || "Place not listed";
  const prog = progressOf(h.tasks);
  const pct = prog.total ? Math.round((prog.done / prog.total) * 100) : 0;

  const milestones = [
    h.registrationClosesAt ? { label: "Registration closes", at: h.registrationClosesAt } : null,
    h.submissionDueAt ? { label: "Submission due", at: h.submissionDueAt } : null,
    h.judgingAt ? { label: "Judging", at: h.judgingAt } : null,
  ].filter(Boolean) as { label: string; at: string }[];

  const rows: [string, ReactNode][] = [
    ...(h.result ? [["Result", <ResultBadge key="r" result={h.result} />] as [string, ReactNode]] : []),
    ["Format", <>{MODE[h.mode] ?? h.mode}{place && <span className="text-text-muted"> · {place}</span>}</>],
    ["Event dates", h.startsAt ? <>{when(h.startsAt)}{h.endsAt && <> to {when(h.endsAt)}</>}</> : <span className="text-text-muted">Not listed</span>],
    ["Prize pool", h.prizeAmount ? <span className="font-mono text-[15px] font-semibold">{money(h.prizeAmount, h.prizeCurrency)}</span> : <span className="text-text-muted">Not listed</span>],
    ["Team cap", h.teamSizeMax ? `Up to ${h.teamSizeMax} members` : <span className="text-text-muted">Not listed</span>],
    [
      "Categories",
      h.categories.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {h.categories.map((c) => (
            <li key={c.slug} className="rounded-[6px] bg-bg-sunken px-2 py-0.5 text-[12px] font-medium text-text-secondary">
              {c.name}
            </li>
          ))}
        </ul>
      ) : (
        <span className="text-text-muted">None yet</span>
      ),
    ],
    [
      "Event page",
      <a key="u" href={h.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 font-medium text-brand-primary hover:underline">
        <span className="truncate">{h.organizer ?? new URL(h.url).hostname}</span>
        <Icon name="external" size={13} label="Opens the event page" />
      </a>,
    ],
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <section aria-labelledby="deadlines-h" className="surface-card p-5">
          <h2 id="deadlines-h" className="font-display text-[17px] font-semibold text-text-primary">Next deadlines</h2>
          {milestones.length === 0 ? (
            <p className="mt-3 text-[14px] text-text-muted">No upcoming deadlines listed yet.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border-default">
              {milestones.map((m) => {
                const urgent = isUrgent(m.at);
                const passed = new Date(m.at).getTime() <= Date.now();
                return (
                  <li key={m.label} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                    <div>
                      <p className="text-[14px] font-medium text-text-primary">{m.label}</p>
                      <p className="font-mono text-[12px] text-text-muted">{when(m.at)}</p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                        passed
                          ? "bg-bg-sunken text-text-muted"
                          : urgent
                            ? "bg-urgency-critical text-text-inverse"
                            : "bg-urgency-calm-soft text-urgency-calm"
                      }`}
                      suppressHydrationWarning
                    >
                      <Icon name={urgent ? "warning-circle" : "clock"} size={12} />
                      {passed ? "Passed" : `In ${countdown(m.at)}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="progress-h" className="surface-card p-5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="progress-h" className="font-display text-[17px] font-semibold text-text-primary">Progress</h2>
            <span className="font-mono text-[12px] font-medium text-text-muted tabular-nums">
              {prog.done} / {prog.total} tasks
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-bg-sunken" aria-hidden>
            <div className="h-full rounded-full bg-text-primary" style={{ width: `${pct}%` }} />
          </div>
          {h.assignments.length === 0 ? (
            <p className="mt-4 text-[14px] text-text-muted">
              No team assigned yet. <Link href={`/h/${h.id}/team`} className="font-medium text-brand-primary underline">Assign roles</Link>.
            </p>
          ) : (
            <ul className="mt-4 flex flex-col gap-2.5">
              {h.assignments.map((a) => {
                const mine = h.tasks.filter((t) => t.assignee?.id === a.member.id);
                const done = mine.filter((t) => t.status === "done").length;
                const open = mine.find((t) => t.status !== "done");
                return (
                  <li key={a.member.id} className="flex items-center gap-2.5 text-[13px]">
                    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-brand-primary" aria-hidden>
                      {initials(a.member.name)}
                    </span>
                    <span className="w-24 shrink-0 truncate font-medium text-text-primary">{a.member.name.split(" ")[0]}</span>
                    <span className="min-w-0 flex-1 truncate text-text-muted">{open ? open.title : mine.length ? "All caught up" : "No tasks"}</span>
                    <span className="font-mono text-[12px] text-text-muted tabular-nums">
                      {done}/{mine.length}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-3 lg:items-start">
        <dl className="surface-card divide-y divide-border-default">
          <div className="px-5 py-3.5">
            <h2 className="font-display text-[17px] font-semibold text-text-primary">Key info</h2>
          </div>
          {rows.map(([label, value]) => (
            <div key={label} className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 px-5 py-2.5">
              <dt className="text-[12px] text-text-muted">{label}</dt>
              <dd className="text-[13px] text-text-primary">{value}</dd>
            </div>
          ))}
        </dl>

        <section aria-labelledby="decision-h" className="surface-card p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 id="decision-h" className="font-display text-[17px] font-semibold text-text-primary">Decision note</h2>
            <span className="inline-flex items-center gap-1 rounded-full bg-bg-inverse px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-text-inverse uppercase">
              <Icon name="lock" size={11} />
              Private
            </span>
          </div>
          {h.decisionNote ? (
            <p className="mt-3 text-[14px] leading-relaxed whitespace-pre-line text-text-secondary">{h.decisionNote}</p>
          ) : (
            <p className="mt-3 text-[14px] text-text-muted">No decision note yet.</p>
          )}
        </section>

        <div className="flex flex-col gap-5">
          <section aria-labelledby="linked-proj-h" className="surface-card p-5">
            <h2 id="linked-proj-h" className="font-display text-[17px] font-semibold text-text-primary">Linked project</h2>
            {h.project ? (
              <Link
                href={`/h/${h.id}/links`}
                className="mt-3 flex items-center gap-3 rounded-[10px] border border-border-default bg-bg-sunken/70 p-3 transition-colors hover:border-border-strong"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-[8px] bg-brand-soft text-brand-primary">
                  <Icon name="folder-simple" size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-text-primary">{h.project.name}</span>
                  <span className="block truncate text-[12px] text-text-muted">
                    {h.project.tech.slice(0, 3).join(" · ") || "View links & submission check"}
                  </span>
                </span>
                <Icon name="chevron-right" size={16} className="text-text-muted" />
              </Link>
            ) : (
              <div className="mt-3">
                <p className="text-[14px] text-text-muted">No project linked yet.</p>
                <Link href={`/h/${h.id}/links`} className="btn btn-secondary btn-sm mt-3">
                  Link or create project
                </Link>
              </div>
            )}
          </section>

          <Suspense fallback={<WinnersLoading />}>
            <Winners id={h.id} />
          </Suspense>
        </div>
      </div>

      {h.eligibility && <Details text={h.eligibility} />}
      <PrizeTracks hackathonId={h.id} tracks={h.prizeTracks} hasProject={Boolean(h.project)} canImport={h.source === "devpost"} />
    </div>
  );
}

function Details({ text }: { text: string }) {
  const lines = text.split("\n").map((line) => {
    const m = line.match(/^([A-Z][^:]{0,60}): (.+)$/);
    return m ? { label: m[1] === "From the team's Opportunities Tracker" ? "Tracker" : m[1], value: m[2] } : { label: null, value: line };
  });
  const summary = lines.find((l) => l.label === "Summary");
  const rows = lines.filter((l) => l !== summary && l.value.trim());
  return (
    <section aria-labelledby="details-h" className="surface-card">
      <h2 id="details-h" className="px-5 pt-4 font-display text-[17px] font-semibold text-text-primary">Details &amp; eligibility</h2>
      {summary && <p className="mx-5 mt-3 rounded-[10px] bg-bg-sunken px-4 py-3 text-[14px] leading-relaxed text-text-primary">{summary.value}</p>}
      <dl className="mt-2 divide-y divide-border-default">
        {rows.map((l, i) => (
          <div key={i} className="grid gap-1 px-5 py-3 sm:grid-cols-[170px_minmax(0,1fr)] sm:gap-4">
            <dt className="text-[12px] text-text-muted">{l.label ?? "Eligibility"}</dt>
            <dd className="text-[14px] leading-relaxed text-text-primary">{l.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ResultBadge({ result }: { result: keyof typeof RESULT_META }) {
  const r = RESULT_META[result];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${r.cls}`}>
      {r.word}
    </span>
  );
}
