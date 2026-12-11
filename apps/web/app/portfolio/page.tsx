import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { ROLES, type PortfolioDto, type PortfolioEntryDto } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { EmptyState as Empty } from "@/components/shell/page-header";
import { Wordmark } from "@/components/shell/rail";
import { api, ApiError } from "@/lib/api";
import { PROJECT_LINKS, ROLE_LABEL } from "@/lib/format";
import { RESULT_META } from "@/lib/stage";
import { SESSION_COOKIE } from "@/lib/session-cookie";
import { MYT } from "@/lib/time";
import { initials } from "@/lib/workspace";

// Public, read-only, outside the app shell. Filters live in the URL: ?member= is the link a member puts in a CV.
type Search = { member?: string; category?: string };
type Props = { searchParams: Promise<Search> };

const qs = (s: Search) => {
  const p = new URLSearchParams(Object.entries(s).filter(([, v]) => v) as [string, string][]).toString();
  return p ? `/portfolio?${p}` : "/portfolio";
};
const load = (s: Search) => api<PortfolioDto>(`/portfolio${qs(s).slice("/portfolio".length)}`);
const monthYear = new Intl.DateTimeFormat("en-MY", { month: "short", year: "numeric", timeZone: MYT });

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const s = await searchParams;
  const data = await load(s).catch(() => null);
  const team = data?.team?.name ?? "Hackathon portfolio";
  const member = data?.members.find((m) => m.id === s.member);
  const title = member ? `${member.name} · ${team}` : team;
  const description = member
    ? `Hackathon projects ${member.name} built with ${team}: their role on each team, the tech, and the results.`
    : data?.team?.pitch ?? `Every hackathon ${team} has entered: the projects, the tech, who built them and how it went.`;
  return { title: { absolute: `${title} · Portfolio` }, description, openGraph: { title, description, type: "profile" } };
}

export default async function PortfolioPage({ searchParams }: Props) {
  const [s, jar] = await Promise.all([searchParams, cookies()]);
  const signedIn = jar.has(SESSION_COOKIE);
  let data: PortfolioDto | null = null;
  let error: string | null = null;
  try {
    data = await load(s);
  } catch (e) {
    error = e instanceof ApiError ? e.message : "The portfolio couldn't load.";
  }
  const member = data?.members.find((m) => m.id === s.member);
  const team = data?.team?.name ?? "Our hackathon portfolio";
  const entries = data?.entries ?? [];
  const realEntries = entries.filter((e) => !e.sample);
  const sampleCount = entries.filter((e) => e.sample).length;
  const winsCount = realEntries.filter((e) => e.result === "won").length;
  const finalistCount = realEntries.filter((e) => e.result === "finalist").length;
  const uniqueProjects = new Set(realEntries.map((e) => e.project?.name).filter(Boolean)).size;
  const roles = member ? ROLES.filter((r) => entries.some((e) => e.team.some((t) => t.id === member.id && t.role === r))) : [];

  return (
    <div className="min-h-dvh bg-bg-canvas text-text-primary">
      <header className="border-b border-border-default bg-bg-surface">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 sm:px-8 lg:px-14">
          <Link href="/portfolio" className="inline-flex items-center gap-2.5">
            <Wordmark dark size={16} />
            <span className="text-[14px] font-medium text-text-muted">
              / {member ? `${team} · ${member.name}` : team}
            </span>
          </Link>
          <span className="ml-auto text-[12px] text-text-muted">Public page · no sign-in needed</span>
          {signedIn && (
            <Link href="/board" className="btn btn-secondary btn-sm">
              <Icon name="arrow-right" size={13} className="rotate-180" />
              Back to board
            </Link>
          )}
        </div>
      </header>

      {sampleCount > 0 && (
        <div className="border-b border-demo-text/20 bg-demo-fill text-demo-text">
          <div className="mx-auto flex max-w-[1200px] items-center gap-2 px-4 py-2.5 text-[13px] font-medium sm:px-8 lg:px-14">
            <Icon name="flag" size={14} className="shrink-0" />
            <span>
              This page includes {sampleCount} sample {sampleCount === 1 ? "entry" : "entries"} for demonstration. Sample entries are labelled{" "}
              <strong>SAMPLE DATA</strong> and are not real results.
            </span>
          </div>
        </div>
      )}

      {!member && (
        <section className="rail bg-bg-inverse text-text-inverse">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-5 px-4 py-10 sm:px-8 sm:py-12 lg:px-14">
            <p className="text-[11px] font-semibold tracking-[0.08em] text-brand-volt uppercase">Hackathon team portfolio</p>
            <h1 className="font-display text-[40px] leading-[1.02] font-bold tracking-[-1.2px] text-balance sm:text-[56px] sm:tracking-[-1.8px]">
              {team}
            </h1>
            {data?.team?.pitch && <p className="max-w-[62ch] text-[16px] leading-relaxed text-text-inverse-muted">{data.team.pitch}</p>}
            <div className="grid max-w-2xl grid-cols-2 gap-3 pt-2 sm:grid-cols-4">
              <StatTile value={realEntries.length} label={realEntries.length === 1 ? "hackathon" : "hackathons"} />
              <StatTile value={winsCount} label={winsCount === 1 ? "win" : "wins"} />
              <StatTile value={finalistCount} label={finalistCount === 1 ? "finalist" : "finalists"} />
              <StatTile value={uniqueProjects} label={uniqueProjects === 1 ? "project" : "projects"} />
            </div>
          </div>
        </section>
      )}

      <main className="mx-auto flex max-w-[1200px] flex-col gap-8 px-4 py-8 sm:px-8 sm:py-10 lg:px-14">
        {member ? (
          <div className="grid gap-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start">
            <aside className="flex flex-col gap-4">
              <div className="surface-card flex flex-col gap-3 p-5">
                <span className="grid size-14 place-items-center rounded-full bg-brand-soft font-display text-lg font-bold text-brand-primary" aria-hidden>
                  {initials(member.name)}
                </span>
                <div>
                  <h1 className="font-display text-[28px] leading-8 font-bold tracking-[-0.8px] text-text-primary">{member.name}</h1>
                  <p className="mt-1 text-[13px] text-text-secondary">
                    {roles.length ? roles.map((r) => ROLE_LABEL[r]).join(" · ") : "Team contributor"}
                  </p>
                </div>
                <Link
                  href={qs({ category: s.category })}
                  className="inline-flex items-center justify-between rounded-[10px] border border-border-default bg-bg-sunken/60 px-3 py-2 text-[13px] font-medium text-text-primary hover:border-border-strong"
                >
                  <span className="inline-flex items-center gap-2">
                    <Icon name="users-three" size={15} />
                    All {team} entries
                  </span>
                  <Icon name="chevron-right" size={14} />
                </Link>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="surface-card p-3 text-center">
                  <p className="font-display text-2xl font-bold text-text-primary tabular-nums">{realEntries.length}</p>
                  <p className="text-[11px] text-text-muted">entries</p>
                </div>
                <div className="surface-card p-3 text-center">
                  <p className="font-display text-2xl font-bold text-text-primary tabular-nums">{winsCount}</p>
                  <p className="text-[11px] text-text-muted">wins</p>
                </div>
                <div className="surface-card p-3 text-center">
                  <p className="font-display text-2xl font-bold text-text-primary tabular-nums">{finalistCount}</p>
                  <p className="text-[11px] text-text-muted">finalists</p>
                </div>
              </div>
            </aside>

            <div className="flex min-w-0 flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-2xl font-bold text-text-primary">Hackathon record</h2>
                {sampleCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-demo-fill px-2.5 py-0.5 text-[11px] font-semibold text-demo-text uppercase">
                    <Icon name="flag" size={11} /> {sampleCount} sample {sampleCount === 1 ? "entry" : "entries"}
                  </span>
                )}
              </div>
              <CategoryBar data={data} s={s} />
              <EntriesList error={error} entries={entries} s={s} highlight={member.id} />
            </div>
          </div>
        ) : (
          <>
            {data && data.members.length > 0 && (
              <section aria-labelledby="members-h" className="flex flex-col gap-3">
                <h2 id="members-h" className="font-display text-2xl font-bold text-text-primary">Members</h2>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {data.members.map((m) => (
                    <li key={m.id}>
                      <Link
                        href={qs({ ...s, member: m.id })}
                        className="surface-card flex h-full flex-col gap-3 p-4 transition-colors hover:border-border-strong"
                      >
                        <span className="grid size-10 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-primary" aria-hidden>
                          {initials(m.name)}
                        </span>
                        <span className="font-semibold text-text-primary">{m.name}</span>
                        <span className="mt-auto inline-flex items-center gap-1 text-[13px] font-medium text-brand-primary">
                          View CV <Icon name="chevron-right" size={14} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section aria-labelledby="results-h" className="flex flex-col gap-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="results-h" className="font-display text-2xl font-bold text-text-primary">Results &amp; entries</h2>
                <span className="font-mono text-[11px] text-text-muted">Dates shown in MYT</span>
              </div>
              <CategoryBar data={data} s={s} />
              <EntriesList error={error} entries={entries} s={s} />
            </section>
          </>
        )}
      </main>

      <footer className="border-t border-border-default">
        <p className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-2 px-4 py-6 font-mono text-[11px] text-text-muted sm:px-8 lg:px-14">
          <span>{team} · All dates in Malaysia Time (UTC+8)</span>
          <span>Kept with HackOps</span>
        </p>
      </footer>
    </div>
  );
}

function StatTile({ value, label }: { value: number; label: string }) {
  return (
    <div className="rounded-[12px] border border-border-inverse bg-bg-inverse-2 px-4 py-3">
      <p className="font-display text-3xl leading-none font-bold text-text-inverse tabular-nums">{value}</p>
      <p className="mt-1 text-[12px] text-text-inverse-muted">{label}</p>
    </div>
  );
}

function CategoryBar({ data, s }: { data: PortfolioDto | null; s: Search }) {
  if (!data || data.categories.length <= 1) return null;
  return (
    <nav aria-label="Category" className="flex flex-wrap gap-2">
      <Chip href={qs({ member: s.member })} active={!s.category}>All categories</Chip>
      {data.categories.map((c) => (
        <Chip key={c.slug} href={qs({ ...s, category: c.slug })} active={s.category === c.slug}>{c.name}</Chip>
      ))}
    </nav>
  );
}

function EntriesList({ error, entries, s, highlight }: { error: string | null; entries: PortfolioEntryDto[]; s: Search; highlight?: string }) {
  if (error) return <Empty title="Portfolio unavailable">{error}</Empty>;
  if (entries.length === 0) {
    return s.member || s.category ? (
      <Empty title="No entries match">
        Nothing here for this filter yet. <Link href="/portfolio" className="font-medium text-brand-primary underline">See every entry</Link>.
      </Empty>
    ) : (
      <Empty title="Nothing to show yet">
        Every hackathon the team submits to becomes an entry here, with the project, the tech, who built it and the result.
      </Empty>
    );
  }
  return (
    <ol className="flex flex-col gap-4">
      {entries.map((e) => <Entry key={e.id} e={e} highlight={highlight} filters={s} />)}
    </ol>
  );
}

/** One public entry: strictly public fields, with mandatory SAMPLE DATA marker for demo rows. */
function Entry({ e, highlight, filters }: { e: PortfolioEntryDto; highlight?: string; filters: Search }) {
  const p = e.project;
  const links = p ? PROJECT_LINKS.filter((l) => p[l.key]) : [];
  const where = e.mode === "online" ? "Online" : [...new Set([e.city, e.country].filter(Boolean))].join(", ");
  const result = e.result ? RESULT_META[e.result] : null;

  return (
    <li
      className={`overflow-hidden rounded-[14px] border ${
        e.sample ? "border-dashed border-demo-text/50 bg-demo-fill/75" : "border-border-default bg-bg-surface"
      }`}
    >
      <div className="grid gap-4 p-5 sm:p-6 md:grid-cols-[90px_minmax(0,1fr)_auto] md:items-start">
        <div className="font-mono text-[12px] text-text-muted">
          {e.endsAt ? monthYear.format(new Date(e.endsAt)) : "Submitted"}
        </div>

        <article className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-text-muted">
            <a href={e.url} target="_blank" rel="noopener noreferrer" className="font-medium text-text-secondary hover:text-text-primary hover:underline">
              {e.title}
            </a>
            {where && <span>· {where}</span>}
          </div>

          <h3 className="mt-1 font-display text-[24px] leading-7 font-bold tracking-[-0.4px] text-text-primary">
            {p?.name ?? <span className="text-text-muted">Project not linked yet</span>}
          </h3>
          {p?.description && <p className="mt-1.5 max-w-[62ch] text-[14px] leading-relaxed text-text-secondary">{p.description}</p>}

          {p && p.tech.length > 0 && (
            <ul aria-label="Tech" className="mt-3 flex flex-wrap gap-1.5">
              {p.tech.map((t) => (
                <li key={t} className="rounded-[6px] bg-bg-sunken px-2 py-0.5 text-[11px] font-medium text-text-secondary">{t}</li>
              ))}
            </ul>
          )}

          {e.categories.length > 0 && (
            <p className="mt-2 text-[12px] text-text-muted">{e.categories.map((c) => c.name).join(" · ")}</p>
          )}

          {links.length > 0 && (
            <ul aria-label="Links" className="mt-4 flex flex-wrap gap-x-4 gap-y-1">
              {links.map((l) => (
                <li key={l.key}>
                  <a href={p![l.key]!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-brand-primary hover:underline">
                    {l.label} <Icon name="external" size={12} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </article>

        <div className="flex flex-wrap items-center gap-2 md:flex-col md:items-end">
          {e.sample && (
            <span className="inline-flex items-center gap-1 rounded-[6px] bg-demo-fill px-2 py-0.5 text-[11px] font-bold tracking-[0.04em] text-demo-text uppercase">
              <Icon name="flag" size={11} /> SAMPLE DATA
            </span>
          )}
          {result ? (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold ${result.cls}`}>
              {result.word}
            </span>
          ) : (
            <span className="rounded-full bg-bg-sunken px-3 py-1 text-[12px] font-medium text-text-muted">
              Awaiting result
            </span>
          )}
        </div>
      </div>

      {e.team.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border-default bg-bg-sunken/50 px-5 py-2.5 sm:px-6">
          <span className="text-[11px] font-semibold tracking-[0.06em] text-text-muted uppercase">Team</span>
          {e.team.map((t) => {
            const me = t.id === highlight;
            return (
              <Link
                key={t.id}
                href={qs({ ...filters, member: t.id })}
                aria-current={me ? "true" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] transition-colors ${
                  me
                    ? "border-brand-primary bg-brand-primary text-text-inverse"
                    : "border-border-default bg-bg-surface text-text-primary hover:border-border-strong"
                }`}
              >
                <span className="font-semibold">{t.name}</span>
                <span className={me ? "opacity-80" : "text-text-muted"}>· {ROLE_LABEL[t.role]}</span>
              </Link>
            );
          })}
        </div>
      )}
    </li>
  );
}

function Chip({ href, active, children }: { href: string; active: boolean; children: string }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`inline-flex min-h-8 items-center rounded-full border px-3 text-[13px] font-medium transition-colors ${
        active
          ? "border-text-primary bg-text-primary text-text-inverse"
          : "border-border-default bg-bg-surface text-text-primary hover:border-border-strong"
      }`}
    >
      {children}
    </Link>
  );
}
