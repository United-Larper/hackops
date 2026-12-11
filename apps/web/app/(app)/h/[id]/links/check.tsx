import { unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";
import type { CheckItem, SubmissionCheckDto } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { api, ApiError } from "@/lib/api";
import { recheck } from "@/lib/actions";
import { clockTime } from "@/lib/time";

const MARK = {
  pass: { icon: "check", word: "Pass", chipCls: "bg-check-pass-soft text-check-pass", rowCls: "" },
  fail: { icon: "x", word: "Fail", chipCls: "bg-check-fail-soft text-check-fail", rowCls: "bg-check-fail-soft/50" },
  unknown: { icon: "help", word: "Unknown", chipCls: "bg-check-unknown-soft text-check-unknown", rowCls: "" },
} as const;
const state = (i: CheckItem) => (i.ok === true ? "pass" : i.ok === false ? "fail" : "unknown");

function Panel({
  children,
  headline,
  meta,
  summaryBar,
  busy,
}: {
  children: ReactNode;
  headline: string;
  meta?: ReactNode;
  summaryBar?: ReactNode;
  busy?: boolean;
}) {
  return (
    <section aria-labelledby="check-h" aria-busy={busy || undefined} className="surface-card overflow-hidden">
      <div className="rail bg-bg-inverse px-5 py-4 text-text-inverse">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold tracking-[0.66px] text-brand-volt uppercase">Pre-submission check</p>
            <h2 id="check-h" className="mt-1 font-display text-[22px] leading-7 font-semibold tracking-[-0.4px] text-text-inverse">
              {headline}
            </h2>
            {meta && <p className="mt-1 font-mono text-[11px] text-text-inverse-muted">{meta}</p>}
          </div>
          <form action={recheck}>
            <button className="btn btn-live btn-sm">
              <Icon name="arrow-clockwise" size={14} />
              Run again
            </button>
          </form>
        </div>
        {summaryBar}
      </div>
      {children}
    </section>
  );
}

export function CheckLoading() {
  return (
    <Panel busy headline="Checking readiness…" meta="Checking repository, README, video, and demo links">
      <p className="px-5 py-5 text-[14px] text-text-muted">Each link gets up to 10 seconds to answer.</p>
    </Panel>
  );
}

/** Runs the check on every render of the tab; it also runs on its own in the 6 hours before the submission deadline. */
export async function SubmissionCheck({ id }: { id: string }) {
  let c: SubmissionCheckDto;
  try {
    c = await api<SubmissionCheckDto>(`/hackathons/${encodeURIComponent(id)}/check`);
  } catch (e) {
    unstable_rethrow(e);
    return (
      <Panel headline="Pre-submission check">
        <p className="px-5 py-5 text-[14px] text-text-muted">{e instanceof ApiError ? e.message : "The check didn't run."}</p>
      </Panel>
    );
  }
  const passed = c.items.filter((i) => i.ok === true).length;
  const failed = c.items.filter((i) => i.ok === false).length;
  const unknown = c.items.filter((i) => i.ok === null).length;
  const total = c.items.length || 1;
  const headline = failed > 0 ? `Not ready — ${failed} blocker${failed === 1 ? "" : "s"}` : unknown > 0 ? `${passed} of ${c.items.length} pass` : "All checks passing";

  return (
    <Panel
      headline={headline}
      meta={<>Last run {clockTime(c.checkedAt)} MYT</>}
      summaryBar={
        <div className="mt-3 flex flex-col gap-2.5">
          <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-border-inverse" aria-hidden>
            <div className="bg-check-pass" style={{ width: `${(passed / total) * 100}%` }} />
            <div className="bg-check-fail" style={{ width: `${(failed / total) * 100}%` }} />
            <div className="bg-text-inverse-muted/40" style={{ width: `${(unknown / total) * 100}%` }} />
          </div>
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-check-pass-soft px-2.5 py-0.5 text-[11px] font-medium text-check-pass">
              <Icon name="check" size={11} /> {passed} pass
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-check-fail-soft px-2.5 py-0.5 text-[11px] font-medium text-check-fail">
              <Icon name="x" size={11} /> {failed} fail
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-check-unknown-soft px-2.5 py-0.5 text-[11px] font-medium text-check-unknown">
              <Icon name="help" size={11} /> {unknown} unknown
            </span>
          </div>
        </div>
      }
    >
      <ul className="divide-y divide-border-default">
        {c.items.map((i) => {
          const m = MARK[state(i)];
          return (
            <li key={i.key} className={`flex flex-wrap items-center gap-3 px-5 py-3.5 ${m.rowCls}`}>
              <span className={`inline-flex w-24 shrink-0 items-center justify-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${m.chipCls}`}>
                <Icon name={m.icon} size={12} />
                {m.word}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-text-primary">{i.label}</p>
                <p className="text-[12px] text-text-secondary">{i.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
