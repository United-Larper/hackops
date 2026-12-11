import { unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";
import type { WinnersDto } from "@hackops/shared";
import { api, ApiError } from "@/lib/api";

function Panel({ children, busy }: { children: ReactNode; busy?: boolean }) {
  return (
    <section aria-labelledby="wins-h" aria-busy={busy || undefined} className="surface-card p-5">
      <h2 id="wins-h" className="font-display text-[17px] font-semibold text-text-primary">What wins here</h2>
      {children}
    </section>
  );
}

export function WinnersLoading() {
  return (
    <Panel busy>
      <p className="mt-2 text-[14px] text-text-muted">Reading past winners on Devpost. The first look at an organizer takes up to a minute; after that it&apos;s kept for a week.</p>
    </Panel>
  );
}

/** Past Devpost winners by the same organizer, or "No past data" rather than a guess. */
export async function Winners({ id }: { id: string }) {
  let w: WinnersDto;
  try {
    w = await api<WinnersDto>(`/hackathons/${encodeURIComponent(id)}/winners`);
  } catch (e) {
    unstable_rethrow(e);
    return (
      <Panel>
        <p className="mt-2 text-[14px] text-text-muted">{e instanceof ApiError ? e.message : "Couldn't load past winners."} Reload the page to try again.</p>
      </Panel>
    );
  }
  const b = w.brief;
  if (!b || !b.winners) return null;
  const rows: [string, ReactNode][] = [
    [
      "Mostly built with",
      b.topTech.length ? (
        <ul className="flex flex-wrap gap-1.5">
          {b.topTech.map((t) => <li key={t} className="rounded-[6px] bg-bg-sunken px-2 py-0.5 text-xs font-medium text-text-secondary">{t}</li>)}
        </ul>
      ) : (
        <span className="text-text-muted">Not listed</span>
      ),
    ],
    ["Average team", b.avgTeam ? <><Big>{b.avgTeam}</Big> {b.avgTeam === 1 ? "person" : "people"}</> : <span className="text-text-muted">Not listed</span>],
    ["Demo video", <><Big>{b.withVideo}</Big> of <Big>{b.winners}</Big> winners</>],
  ];
  return (
    <Panel>
      <dl className="mt-2 divide-y divide-border-default">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[120px_minmax(0,1fr)] items-baseline gap-3 py-2">
            <dt className="text-[12px] text-text-muted">{label}</dt>
            <dd className="text-[14px] text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 border-t border-border-default pt-3 text-[12px] text-text-muted">
        From <Big small>{b.winners}</Big> winners across <Big small>{b.editions}</Big> past {b.editions === 1 ? "edition" : "editions"} by {w.organizer} on Devpost.
      </p>
    </Panel>
  );
}

const Big = ({ children, small }: { children: number; small?: boolean }) => (
  <span className={`font-mono font-semibold text-text-primary tabular-nums ${small ? "text-sm" : "text-lg"}`}>{children}</span>
);
