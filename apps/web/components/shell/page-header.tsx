import type { ReactNode } from "react";
import { DEADLINE_LABEL, type GroupedDueItem } from "@hackops/shared";
import { unstable_rethrow } from "next/navigation";
import { api } from "@/lib/api";
import { Fixtures, type Fixture } from "./fixtures";

/**
 * Page title in Bricolage Grotesque, optional subtitle, filters, and primary action on the right.
 */
export function PageHeader({
  title,
  subtitle,
  filters,
  action,
}: {
  title: string;
  subtitle?: string;
  filters?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center gap-x-5 gap-y-3">
      <div className="min-w-0 flex-1">
        <h1 className="font-display text-[28px] leading-[34px] font-semibold tracking-[-0.8px] text-text-primary sm:text-[32px] sm:leading-[38px]">
          {title}
        </h1>
        {subtitle && <p className="mt-1 text-[14px] leading-5 text-text-secondary">{subtitle}</p>}
      </div>
      {filters && <div className="flex flex-wrap gap-2">{filters}</div>}
      {action && <div className="ml-auto flex flex-wrap items-center gap-2">{action}</div>}
    </header>
  );
}

const toFixture = (d: GroupedDueItem): Fixture => ({
  id: d.id,
  at: d.at,
  group: d.group,
  event: d.task ?? d.hackathon,
  what: d.task ? `${DEADLINE_LABEL.task} · ${d.hackathon}` : DEADLINE_LABEL[d.kind],
  href: d.task ? `/h/${d.hackathonId}/tasks` : d.kind === "check" ? `/h/${d.hackathonId}/links` : `/h/${d.hackathonId}`,
});

/** The next 7 days' deadlines. Mounted where deadline triage lives; hides cleanly when empty. */
export async function DueSoon() {
  const items = await api<GroupedDueItem[]>("/deadlines?days=7").catch((e: unknown) => {
    unstable_rethrow(e);
    console.error("Due-soon panel:", e);
    return null;
  });
  return <Fixtures items={items && items.map(toFixture)} />;
}

/** What an empty page or column shows: what will appear here, and where it comes from. */
export function EmptyState({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-[14px] border border-dashed border-border-strong bg-bg-sunken/60 px-6 py-10 sm:px-10">
      <p className="font-display text-xl font-semibold text-text-primary">{title}</p>
      <div className="mt-2 max-w-[62ch] text-[14px] leading-relaxed text-text-secondary">{children}</div>
    </div>
  );
}
