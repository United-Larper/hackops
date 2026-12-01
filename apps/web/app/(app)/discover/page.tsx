import { unstable_rethrow } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import { briefLine, type CategoryDto, type HackathonDto, type WinnersBrief } from "@hackops/shared";
import { FilterSelect } from "@/components/filter-select";
import { Icon } from "@/components/icon";
import { SearchInput } from "@/components/search-input";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { api, ApiError } from "@/lib/api";
import { money } from "@/lib/format";
import { clockTime, isUrgent, shortDate } from "@/lib/time";
import { decide } from "./actions";
import { DecideMenu, RefreshButton } from "./controls";

export const metadata: Metadata = { title: "Discover" };

type Search = { q?: string; region?: string; category?: string; within?: string; all?: string };

const REGIONS = [
  { value: "", label: "Everywhere" },
  { value: "malaysia", label: "Malaysia" },
  { value: "online", label: "Online" },
  { value: "overseas", label: "Overseas" },
];
const SOURCE: Record<string, string> = { devpost: "Devpost", mlh: "MLH", "my-list": "Malaysian list", demo: "Demo data" };
const PAGE = 40;

const qs = (s: Search, change: Partial<Search> = {}) => {
  const p = new URLSearchParams(Object.entries({ ...s, ...change }).filter(([, v]) => v) as [string, string][]);
  const out = p.toString();
  return out ? `?${out}` : "";
};

export default async function DiscoverPage({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams;
  const query = new URLSearchParams({ stage: "discovered", open: "1", sort: "deadline" });
  if (s.q) query.set("q", s.q);
  if (s.region) query.set("region", s.region);
  if (s.category) query.set("category", s.category);
  if (s.within) query.set("closesWithin", s.within);

  let rows: HackathonDto[] = [];
  let categories: CategoryDto[] = [];
  let briefs: Record<string, WinnersBrief | null> = {};
  let error: string | null = null;
  try {
    [rows, categories, briefs] = await Promise.all([
      api<HackathonDto[]>(`/hackathons?${query}`),
      api<CategoryDto[]>("/categories"),
      api<Record<string, WinnersBrief | null>>("/hackathons/winners"),
    ]);
  } catch (e) {
    unstable_rethrow(e); // let the sign-in redirect through
    error = e instanceof ApiError ? e.message : "Couldn't load hackathons.";
  }
  const shown = s.all ? rows : rows.slice(0, PAGE);
  const filtered = Boolean(s.q || s.region || s.category || s.within);
  const queryString = qs(s).slice(1);
  const now = new Date();

  return (
    <>
      <PageHeader title="Discover" action={<RefreshButton />} />

      <div role="search" className="flex flex-wrap items-center gap-2" aria-label="Filter hackathons">
        <SearchInput
          basePath="/discover"
          query={queryString}
          value={s.q ?? ""}
          placeholder="Search title, organizer, place…"
          ariaLabel="Search hackathons"
          resetKeys={["all"]}
          className="w-full sm:w-64"
        />
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">Where</legend>
          {REGIONS.map((r) => {
            const on = (s.region ?? "") === r.value;
            return (
              <Link
                key={r.value}
                href={`/discover${qs(s, { region: r.value, all: "" })}`}
                aria-current={on ? "true" : undefined}
                className={`inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors ${
                  on ? "border-line-strong bg-text text-ground" : "border-line bg-panel hover:border-line-strong"
                }`}
              >
                {r.label}
              </Link>
            );
          })}
        </fieldset>
        <FilterSelect
          basePath="/discover"
          query={queryString}
          name="category"
          value={s.category ?? ""}
          ariaLabel="Category"
          resetKeys={["all"]}
          options={[{ value: "", label: "All categories" }, ...categories.map((c) => ({ value: c.slug, label: c.name }))]}
        />
        <FilterSelect
          basePath="/discover"
          query={queryString}
          name="within"
          value={s.within ?? ""}
          ariaLabel="Next deadline"
          resetKeys={["all"]}
          options={[
            { value: "", label: "Any deadline" },
            { value: "7", label: "Within 7 days" },
            { value: "30", label: "Within 30 days" },
          ]}
        />
        {filtered && (
          <Link href="/discover" className="inline-flex h-9 items-center px-1.5 text-sm text-muted underline hover:text-text">
            Clear filters
          </Link>
        )}
      </div>

      {error ? (
        <EmptyState title="Can't reach the API">{error}</EmptyState>
      ) : rows.length === 0 ? (
        filtered ? (
          <EmptyState title={s.q ? "Nothing matches your search" : "Nothing matches these filters"}>
            Try another search or filter, or <Link href="/discover" className="underline">clear them</Link>.
          </EmptyState>
        ) : (
          <EmptyState title="No hackathons found yet">
            Press <strong>Refresh now</strong> to check Devpost, MLH and the Malaysian list, or wait for the daily check at 08:00 MYT.
          </EmptyState>
        )
      ) : (
        <section aria-labelledby="results-h">
          <h2 id="results-h" className="mb-2 text-sm text-muted">
            {rows.length} open hackathon{rows.length === 1 ? "" : "s"}, closing soonest first
          </h2>
          <ol className="divide-y divide-line overflow-hidden rounded-[10px] border border-line bg-panel">
            {shown.map((h) => (
              <Row key={h.id} h={h} now={now} briefs={briefs} />
            ))}
          </ol>
          {!s.all && rows.length > PAGE && (
            <Link href={`/discover${qs(s, { all: "1" })}`} className="mt-3 inline-block text-sm font-semibold underline">
              Show all {rows.length}
            </Link>
          )}
        </section>
      )}
    </>
  );
}

function Row({ h, now, briefs }: { h: HackathonDto; now: Date; briefs: Record<string, WinnersBrief | null> }) {
  const next = h.registrationClosesAt ?? h.submissionDueAt;
  const nextLabel = h.registrationClosesAt ? "Registration closes" : "Submission due";
  const urgent = next ? isUrgent(next, now) : false;
  const left = next ? timeLeft(next, now) : null;
  const place = h.mode === "online" ? "Online" : [h.city, h.country].filter(Boolean).join(", ") || "Place not listed";
  const where = [h.organizer, place].filter(Boolean).join(" · ");

  return (
    <li className="grid grid-cols-[48px_minmax(0,1fr)] gap-x-4 gap-y-2.5 px-4 py-3.5 sm:px-5 lg:grid-cols-[52px_minmax(0,1fr)_150px_170px_auto] lg:items-center">
      <div
        className={`row-span-2 flex size-12 flex-col items-center justify-center gap-0.5 rounded-md bg-panel-2 font-display leading-none lg:row-span-1 lg:size-[52px] ${
          left === null ? "text-muted" : urgent ? "text-live-text" : "text-text"
        }`}
        aria-label={left === null ? "No deadline listed" : `${left.n} ${left.unit.toLowerCase()} left`}
      >
        <span className="text-[22px] font-extrabold tabular-nums">{left?.n ?? "–"}</span>
        <span className="text-[10px] font-bold tracking-[0.08em]">{left?.unit ?? "DAYS"}</span>
      </div>

      <div className="min-w-0">
        <Link href={`/h/${h.id}`} className="inline-block max-w-full truncate text-[15px] font-semibold hover:underline">
          {h.title}
        </Link>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted">
          {where && <span>{where} ·</span>}
          <a href={h.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-text hover:underline">
            {SOURCE[h.source] ?? h.source}
            <Icon name="arrow-right" size={12} className="-rotate-45" label="Opens the event page" />
          </a>
        </p>
        {summaryOf(h.eligibility) && <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-muted">{summaryOf(h.eligibility)}</p>}
        <WinsLine h={h} briefs={briefs} />
        {h.categories.length > 0 && (
          <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Categories">
            {h.categories.map((c) => (
              <li key={c.slug} className="rounded-[3px] bg-panel-2 px-2 py-0.5 text-xs font-medium">
                {c.name}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="col-start-2 flex flex-wrap items-baseline gap-x-6 gap-y-1 lg:contents">
        <p className="text-sm">
          <span className="block text-xs text-muted">Prize</span>
          <span className="font-display text-xl font-bold">{h.prizeAmount ? money(h.prizeAmount, h.prizeCurrency) : "Not listed"}</span>
        </p>
        <p className="text-sm">
          <span className="block text-xs text-muted">{next ? nextLabel : "Deadline"}</span>
          {next ? (
            <span className={`text-[15px] font-semibold ${urgent ? "text-live-text" : ""}`}>
              {shortDate(next)}, {clockTime(next)}
            </span>
          ) : (
            <span className="font-display text-xl font-bold">Not listed</span>
          )}
        </p>
      </div>

      <div className="col-start-2 flex gap-2 lg:col-start-auto lg:justify-end">
        <DecideMenu id={h.id} action={decide} />
      </div>
    </li>
  );
}

/** Whole days left, or whole hours on the last day. */
function timeLeft(to: string, now: Date) {
  const hours = Math.max(0, Math.floor((new Date(to).getTime() - now.getTime()) / 3_600_000));
  if (hours >= 24) {
    const n = Math.floor(hours / 24);
    return { n, unit: n === 1 ? "DAY" : "DAYS" };
  }
  return { n: hours, unit: hours === 1 ? "HR" : "HRS" };
}

/** The "Summary: …" line of a curated-list entry (scripts/tracker-to-list.mjs); scraped events have none. */
const summaryOf = (eligibility: string | null) => eligibility?.match(/^Summary: (.+)$/m)?.[1] ?? null;

/**
 * "What wins here" in one line. Discover only shows briefs already fetched (a brief costs about 20 Devpost requests),
 * so an unfetched Devpost event links to its workspace overview, which fetches it.
 */
function WinsLine({ h, briefs }: { h: HackathonDto; briefs: Record<string, WinnersBrief | null> }) {
  const known = h.source === "devpost" && h.organizer ? briefs[h.organizer] : null;
  const line = known ? briefLine(known) : null;
  if (line) {
    return (
      <p className="mt-1 flex items-start gap-1.5 text-[13px]">
        <Icon name="trophy" size={14} className="mt-0.5 shrink-0 text-muted" />
        <span>{line}</span>
      </p>
    );
  }
  if (h.source === "devpost" && h.organizer && !(h.organizer in briefs)) {
    return (
      <Link href={`/h/${h.id}`} className="mt-1 inline-flex min-h-6 items-center gap-1.5 text-[13px] text-muted underline hover:text-text">
        <Icon name="trophy" size={14} />
        See what wins here
      </Link>
    );
  }
  return null;
}
