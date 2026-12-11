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
import { clockTime, countdown, dayOfMonth, isUrgent, monthName, shortDate } from "@/lib/time";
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
    unstable_rethrow(e);
    error = e instanceof ApiError ? e.message : "Couldn't load hackathons.";
  }
  const shown = s.all ? rows : rows.slice(0, PAGE);
  const filtered = Boolean(s.q || s.region || s.category || s.within);
  const queryString = qs(s).slice(1);
  const now = new Date();
  const dueThisWeek = rows.filter((h) => {
    const next = h.registrationClosesAt ?? h.submissionDueAt;
    if (!next) return false;
    const ms = new Date(next).getTime() - now.getTime();
    return ms > 0 && ms <= 7 * 86_400_000;
  }).length;

  return (
    <>
      <PageHeader
        title="Discover"
        subtitle={
          rows.length > 0
            ? `${rows.length} open hackathon${rows.length === 1 ? "" : "s"} · ${dueThisWeek} closing within 7 days · MYT`
            : "Fresh events from Devpost, MLH, and the curated Malaysian list"
        }
        action={<RefreshButton />}
      />

      <div role="search" className="surface-card flex flex-col gap-3 p-3" aria-label="Filter hackathons">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            basePath="/discover"
            query={queryString}
            value={s.q ?? ""}
            placeholder="Search title, organizer, place…"
            ariaLabel="Search hackathons"
            resetKeys={["all"]}
            className="min-w-[220px] flex-1"
          />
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
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <fieldset className="flex flex-wrap gap-1.5">
            <legend className="sr-only">Where</legend>
            {REGIONS.map((r) => {
              const on = (s.region ?? "") === r.value;
              return (
                <Link
                  key={r.value}
                  href={`/discover${qs(s, { region: r.value, all: "" })}`}
                  aria-current={on ? "true" : undefined}
                  className={`inline-flex h-8 items-center rounded-full border px-3 text-[13px] font-medium transition-colors ${
                    on
                      ? "border-text-primary bg-text-primary text-text-inverse"
                      : "border-border-default bg-bg-surface text-text-primary hover:border-border-strong"
                  }`}
                >
                  {r.label}
                </Link>
              );
            })}
          </fieldset>
          {filtered && (
            <Link href="/discover" className="ml-auto inline-flex h-8 items-center px-2 text-[13px] font-medium text-brand-primary hover:underline">
              Clear filters
            </Link>
          )}
        </div>
      </div>

      {error ? (
        <EmptyState title="Can't reach the API">{error}</EmptyState>
      ) : rows.length === 0 ? (
        filtered ? (
          <EmptyState title={s.q ? "Nothing matches your search" : "Nothing matches these filters"}>
            Try another search or filter, or <Link href="/discover" className="font-medium text-brand-primary underline">clear them</Link>.
          </EmptyState>
        ) : (
          <EmptyState title="No hackathons found yet">
            Press <strong>Refresh</strong> to check Devpost, MLH and the Malaysian list, or wait for the daily check at 08:00 MYT.
          </EmptyState>
        )
      ) : (
        <section aria-labelledby="results-h">
          <h2 id="results-h" className="mb-3 text-[11px] font-semibold tracking-[0.66px] text-text-muted uppercase">
            Open hackathons · {rows.length} · soonest deadline first
          </h2>
          <ol className="flex flex-col gap-3">
            {shown.map((h) => (
              <Row key={h.id} h={h} now={now} briefs={briefs} />
            ))}
          </ol>
          {!s.all && rows.length > PAGE && (
            <Link href={`/discover${qs(s, { all: "1" })}`} className="mt-4 inline-block text-sm font-semibold text-brand-primary underline">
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
  const warning = next ? !urgent && new Date(next).getTime() - now.getTime() < 7 * 86_400_000 : false;
  const left = next ? timeLeft(next, now) : null;
  const place = h.mode === "online" ? "Online" : [h.city, h.country].filter(Boolean).join(", ") || "Place not listed";
  const meta = [h.organizer, place, h.prizeAmount ? money(h.prizeAmount, h.prizeCurrency) : null].filter(Boolean).join(" · ");

  return (
    <li className="surface-card grid grid-cols-[56px_minmax(0,1fr)] gap-x-4 gap-y-3 p-4 transition-colors hover:border-border-strong sm:px-5 lg:grid-cols-[56px_minmax(0,1fr)_210px_auto] lg:items-center">
      <div
        className={`flex flex-col items-center justify-center rounded-[10px] py-2 text-center ${
          urgent ? "bg-urgency-critical-soft text-urgency-critical" : "bg-bg-sunken text-text-primary"
        }`}
        aria-label={left === null ? "No deadline listed" : `${left.n} ${left.unit.toLowerCase()} left`}
      >
        <span className="font-mono text-[10px] leading-3 font-semibold tracking-[0.06em] uppercase">
          {next ? monthName(next) : left?.unit ?? "TBD"}
        </span>
        <span className="font-display text-[22px] leading-6 font-bold tabular-nums">
          {next ? dayOfMonth(next) : left?.n ?? "–"}
        </span>
        {left && (
          <span className="font-mono text-[10px] leading-3 text-text-muted tabular-nums">
            {left.n}
            {left.unit === "HRS" || left.unit === "HR" ? "h" : "d"}
          </span>
        )}
      </div>

      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <Link href={`/h/${h.id}`} className="truncate text-[16px] leading-6 font-semibold text-text-primary hover:underline">
            {h.title}
          </Link>
          <a
            href={h.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[12px] font-medium text-text-muted hover:text-text-primary hover:underline"
          >
            {SOURCE[h.source] ?? h.source}
            <Icon name="external" size={12} label="Opens the event page" />
          </a>
        </div>
        {meta && <p className="mt-0.5 text-[13px] leading-[18px] text-text-secondary">{meta}</p>}
        {summaryOf(h.eligibility) && <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-text-muted">{summaryOf(h.eligibility)}</p>}
        <WinsLine h={h} briefs={briefs} />
        {h.categories.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Categories">
            {h.categories.map((c) => (
              <li key={c.slug} className="rounded-[6px] bg-bg-sunken px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                {c.name}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="col-start-2 flex flex-col items-start gap-1 lg:col-start-auto">
        <span className="text-[11px] font-semibold tracking-[0.04em] text-text-muted uppercase">
          {next ? nextLabel : "Deadline"}
        </span>
        {next ? (
          <>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
                urgent
                  ? "bg-urgency-critical text-text-inverse"
                  : warning
                    ? "bg-urgency-warning-soft text-urgency-warning"
                    : "bg-urgency-calm-soft text-urgency-calm"
              }`}
            >
              <Icon name={urgent ? "warning-circle" : "clock"} size={12} />
              Closes in {countdown(next, now)}
            </span>
            <span className="font-mono text-[11px] text-text-muted">
              {shortDate(next)} · {clockTime(next)} MYT
            </span>
          </>
        ) : (
          <span className="text-[13px] text-text-muted">Not listed</span>
        )}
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

const summaryOf = (eligibility: string | null) => eligibility?.match(/^Summary: (.+)$/m)?.[1] ?? null;

function WinsLine({ h, briefs }: { h: HackathonDto; briefs: Record<string, WinnersBrief | null> }) {
  const known = h.source === "devpost" && h.organizer ? briefs[h.organizer] : null;
  const line = known ? briefLine(known) : null;
  if (line) {
    return (
      <p className="mt-1.5 flex items-start gap-1.5 text-[13px] text-text-secondary">
        <Icon name="trophy" size={14} className="mt-0.5 shrink-0 text-result-won" />
        <span>{line}</span>
      </p>
    );
  }
  if (h.source === "devpost" && h.organizer && !(h.organizer in briefs)) {
    return (
      <Link href={`/h/${h.id}`} className="mt-1.5 inline-flex min-h-6 items-center gap-1.5 text-[13px] font-medium text-brand-primary hover:underline">
        <Icon name="trophy" size={14} />
        See what wins here
      </Link>
    );
  }
  return null;
}
