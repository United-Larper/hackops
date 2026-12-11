import Link from "next/link";
import type { DueGroup } from "@hackops/shared";
import { clockTime, countdown, isUrgent, shortDate } from "@/lib/time";
import { Icon } from "../icon";

export type Fixture = {
  id: string;
  at: string; // ISO, UTC
  group: DueGroup;
  event: string;
  what: string;
  href: string;
};

const GROUP_LABEL: Record<DueGroup, string> = { today: "Today", tomorrow: "Tomorrow", week: "This week" };
const SHOWN = 5;

function row(items: Fixture[], f: Fixture, i: number, now: Date) {
  const urgent = isUrgent(f.at, now);
  return (
    <li key={f.id} className={i > 0 ? "max-sm:hidden" : ""}>
      {f.group !== items[i - 1]?.group && (
        <p className="pt-2.5 pb-1 text-[11px] font-semibold tracking-[0.66px] text-text-inverse-muted uppercase">
          {GROUP_LABEL[f.group]}
        </p>
      )}
      <Link
        href={f.href}
        className="grid grid-cols-[76px_54px_1fr_auto] items-center gap-x-3 rounded-[6px] border-t border-border-inverse px-2 py-2 text-[14px] transition-colors duration-150 hover:bg-bg-inverse-2 sm:grid-cols-[96px_74px_minmax(0,1fr)_minmax(200px,1fr)_96px]"
      >
        <span className="font-mono text-[13px] font-medium text-text-inverse-muted tabular-nums">{shortDate(f.at)}</span>
        <span className={`font-mono text-[13px] font-semibold tabular-nums ${urgent ? "text-brand-volt" : "text-text-inverse"}`}>
          {clockTime(f.at)}
        </span>
        <span className="truncate font-medium text-text-inverse">{f.event}</span>
        <span className="truncate text-text-inverse-muted max-sm:hidden">{f.what}</span>
        <span className={`text-right font-mono text-[13px] font-semibold tabular-nums ${urgent ? "text-brand-volt" : "text-text-inverse"}`}>
          {countdown(f.at, now)}
        </span>
      </Link>
    </li>
  );
}

/**
 * The due-soon slot: the next 7 days' deadlines grouped by MYT day.
 * Returns null when nothing is due so empty weeks take zero space.
 */
export function Fixtures({ items, now = new Date() }: { items: Fixture[] | null; now?: Date }) {
  if (items && items.length === 0) return null;
  return (
    <section aria-labelledby="fixtures-h" className="rail rounded-[14px] border border-border-inverse bg-bg-inverse px-4 py-3.5 text-text-inverse sm:px-5">
      <div className="flex items-center gap-2">
        <span className="size-2 rounded-full bg-brand-volt" aria-hidden />
        <h2 id="fixtures-h" className="text-[11px] font-semibold tracking-[0.66px] text-brand-volt uppercase">
          Due soon · next 7 days
        </h2>
      </div>
      {!items ? (
        <p className="flex items-center gap-2 py-2 text-[14px] text-text-inverse-muted">
          <Icon name="warning-circle" />
          Deadlines couldn&apos;t be loaded. Is the HackOps API running?
        </p>
      ) : (
        <>
          <ol className="mt-1.5">{items.slice(0, SHOWN).map((f, i) => row(items, f, i, now))}</ol>
          {items.length > SHOWN && (
            <details className="group max-sm:hidden">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 border-t border-border-inverse pt-2 text-[13px] font-medium text-text-inverse-muted hover:text-text-inverse [&::-webkit-details-marker]:hidden">
                {items.length - SHOWN} more this week
                <span className="transition-transform duration-150 group-open:rotate-180">
                  <Icon name="caret-down" size={14} />
                </span>
              </summary>
              <ol>{items.slice(SHOWN).map((f, i) => row(items, f, i + SHOWN, now))}</ol>
            </details>
          )}
        </>
      )}
    </section>
  );
}
