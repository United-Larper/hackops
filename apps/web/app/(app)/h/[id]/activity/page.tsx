import { Icon } from "@/components/icon";
import { clockTime, shortDate, shortDayMonth } from "@/lib/time";
import { getWorkspace, initials } from "@/lib/workspace";
import { NoteForm } from "./note-form";

export default async function ActivityTab({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = await getWorkspace(id);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,380px)] lg:items-start">
      <div className="lg:col-start-2 lg:row-start-1">
        <NoteForm hackathonId={h.id} />
      </div>
      <section aria-labelledby="feed-h" className="surface-card lg:col-start-1 lg:row-start-1">
        <div className="border-b border-border-default bg-bg-sunken/60 px-5 py-3">
          <h2 id="feed-h" className="text-[11px] font-semibold tracking-[0.66px] text-text-muted uppercase">
            Activity log · newest first
          </h2>
        </div>
        {h.activity.length === 0 ? (
          <p className="px-5 py-6 text-[14px] text-text-muted">Nothing yet. Changes and notes show up here as the team works.</p>
        ) : (
          <ol className="divide-y divide-border-default">
            {h.activity.map((a) =>
              a.kind === "note" ? (
                <li key={a.id} className="flex items-start gap-3 px-5 py-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-bg-sunken text-text-primary" aria-hidden>
                    <Icon name="lock" size={14} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14px] font-semibold text-text-primary">{a.member?.name ?? "Someone on the team"}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-bg-inverse px-2 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-text-inverse uppercase">
                        Private
                      </span>
                    </div>
                    <p className="mt-1 text-[14px] leading-relaxed whitespace-pre-line text-text-secondary">{a.text}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {a.member && (
                      <span className="grid size-6 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-brand-primary" aria-hidden>
                        {initials(a.member.name)}
                      </span>
                    )}
                    <span className="font-mono text-[11px] text-text-muted">
                      {shortDate(a.createdAt)} · {clockTime(a.createdAt)}
                    </span>
                  </div>
                </li>
              ) : (
                <li key={a.id} className="flex items-center gap-3 px-5 py-3 text-[13px]">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-bg-sunken text-text-secondary" aria-hidden>
                    <Icon name="activity" size={14} />
                  </span>
                  <span className="min-w-0 flex-1 text-text-primary">
                    {a.text}
                    {a.member && <span className="text-text-muted"> · {a.member.name}</span>}
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-text-muted tabular-nums">
                    {shortDayMonth(a.createdAt)} {clockTime(a.createdAt)} MYT
                  </span>
                </li>
              ),
            )}
          </ol>
        )}
        {h.activity.length === 50 && <p className="border-t border-border-default px-5 py-2.5 text-[12px] text-text-muted">Showing the latest 50.</p>}
      </section>
    </div>
  );
}
