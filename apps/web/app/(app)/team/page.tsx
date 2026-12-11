import { unstable_rethrow } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import type { MemberDto, TeamWorkloadDto, WorkloadRow } from "@hackops/shared";
import { Accountable } from "@/components/accountable";
import { Icon } from "@/components/icon";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { api, ApiError } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/format";
import { shortDate } from "@/lib/time";
import { initials } from "@/lib/workspace";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  let members: MemberDto[] = [];
  let work: TeamWorkloadDto = { hackathons: [], members: [] };
  let error: string | null = null;
  try {
    [members, work] = await Promise.all([api<MemberDto[]>("/members"), api<TeamWorkloadDto>("/team/workload")]);
  } catch (e) {
    unstable_rethrow(e);
    error = e instanceof ApiError ? e.message : "Couldn't load the team.";
  }
  const rows = new Map(work.members.map((r) => [r.member.id, r]));
  const title = new Map(work.hackathons.map((h) => [h.id, h.title]));
  const maxTasks = Math.max(1, ...members.map((m) => rows.get(m.id)?.openTasks ?? 0));
  const allClashes = members.flatMap((m) =>
    (rows.get(m.id)?.clashes ?? []).map(([a, b]) => `${m.name.split(" ")[0]}: ${title.get(a)} & ${title.get(b)}`),
  );

  return (
    <>
      <PageHeader
        title="Team"
        subtitle={members.length > 0 ? `${members.length} member${members.length === 1 ? "" : "s"} · workload across Registered and Building hackathons` : undefined}
      />

      <p className="flex items-center gap-2 rounded-[10px] border border-border-default bg-bg-sunken/70 px-4 py-2.5 text-[13px] text-text-secondary">
        <Icon name="lock" size={15} className="shrink-0 text-text-muted" />
        Members are added and removed in the database via CLI (<code className="font-mono text-xs text-text-primary">pnpm --filter api add-member</code>). You can edit profiles and view responsibilities here.
      </p>

      {error ? (
        <EmptyState title="Team unavailable">{error}</EmptyState>
      ) : members.length === 0 ? (
        <EmptyState title="No members yet">
          Members are added in the database: <code className="font-mono">pnpm --filter api add-member &quot;Name&quot; email</code>. Their workload across active hackathons and who is accountable for what will show up here.
        </EmptyState>
      ) : (
        <>
          <section aria-labelledby="members-h" className="surface-card p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="members-h" className="font-display text-[17px] font-semibold text-text-primary">Workload</h2>
              <p className="text-[12px] text-text-muted">Active hackathons &amp; open tasks</p>
            </div>
            <ul className="divide-y divide-border-default">
              {members.map((m) => (
                <MemberRow key={m.id} m={m} row={rows.get(m.id)} maxTasks={maxTasks} title={title} />
              ))}
            </ul>
            {allClashes.length > 0 && (
              <div className="mt-4 flex items-start gap-2 rounded-[10px] border border-urgency-warning/30 bg-urgency-warning-soft px-4 py-3 text-[13px] font-medium text-urgency-warning">
                <Icon name="warning-circle" size={16} className="mt-0.5 shrink-0" />
                <span>Overlapping active dates: {allClashes.join(" · ")}</span>
              </div>
            )}
          </section>

          <Grid members={members} work={work} rows={rows} />
        </>
      )}
    </>
  );
}

function MemberRow({ m, row, maxTasks, title }: { m: MemberDto; row?: WorkloadRow; maxTasks: number; title: Map<string, string> }) {
  const active = row?.hackathons.length ?? 0;
  const open = row?.openTasks ?? 0;
  const pct = open ? Math.max(8, Math.round((open / maxTasks) * 100)) : 0;
  const barColor = open >= 8 ? "bg-urgency-critical" : open >= 5 ? "bg-urgency-warning" : "bg-urgency-calm";

  return (
    <li className="grid grid-cols-[minmax(0,1fr)] gap-x-6 gap-y-3 py-3.5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,260px)_minmax(0,1fr)_auto] sm:items-center">
      <Link href={`/team/${m.id}`} className="group flex min-w-0 items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-primary" aria-hidden>
          {initials(m.name)}
        </span>
        <span className="min-w-0">
          <span className="block text-[14px] font-semibold text-text-primary group-hover:underline">{m.name}</span>
          <span className="block truncate text-[12px] text-text-muted">
            {[m.preferredRoles.map((r) => ROLE_LABEL[r]).join(" · "), m.skills.slice(0, 3).join(", ")].filter(Boolean).join(" — ") || "No roles or skills yet"}
          </span>
        </span>
      </Link>

      <div className="flex flex-col gap-1.5">
        <div className="h-2 w-full overflow-hidden rounded-full bg-bg-sunken" aria-hidden>
          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
        </div>
        {row?.clashes.map(([a, b]) => (
          <p key={`${a}-${b}`} className="flex items-start gap-1.5 text-[12px] font-medium text-urgency-warning">
            <Icon name="warning-circle" size={14} className="mt-px shrink-0" />
            <span>
              Dates clash: {title.get(a)} and {title.get(b)}
            </span>
          </p>
        ))}
      </div>

      <p className="flex items-baseline gap-4 font-mono text-[12px] text-text-muted sm:justify-end">
        <span>
          <span className="font-semibold text-text-primary tabular-nums">{active}</span> active
        </span>
        <span className={open >= 8 ? "font-semibold text-urgency-critical" : ""}>
          <span className="tabular-nums">{open}</span> {open === 1 ? "task" : "tasks"}
        </span>
      </p>
    </li>
  );
}

/** Members down the side, active hackathons across: each cell is the member's role, with a star for the one accountable person. */
function Grid({ members, work, rows }: { members: MemberDto[]; work: TeamWorkloadDto; rows: Map<string, WorkloadRow> }) {
  const cell = (memberId: string, hackathonId: string) => rows.get(memberId)?.hackathons.find((x) => x.id === hackathonId);
  const unaccountable = work.hackathons.filter((h) => !members.some((m) => cell(m.id, h.id)?.accountable));

  return (
    <section aria-labelledby="grid-h" className="surface-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-4">
        <h2 id="grid-h" className="font-display text-[17px] font-semibold text-text-primary">Who&apos;s responsible</h2>
        <span className="text-[12px] text-text-muted">Star = accountable owner</span>
      </div>
      {work.hackathons.length === 0 ? (
        <p className="border-t border-border-default px-5 py-6 text-[14px] text-text-muted">
          No hackathons are Registered or Building right now. Once one is, its team shows up here.
        </p>
      ) : (
        <>
          <div className="relative overflow-x-auto border-t border-border-default">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="bg-bg-sunken/70">
                <tr className="border-b border-border-default align-bottom">
                  <th scope="col" className="sticky left-0 bg-bg-sunken/95 px-5 py-3 text-[11px] font-semibold tracking-[0.06em] text-text-muted uppercase">
                    Member
                  </th>
                  {work.hackathons.map((h) => {
                    const nobody = !members.some((m) => cell(m.id, h.id)?.accountable);
                    return (
                      <th key={h.id} scope="col" className="min-w-44 px-3 py-3 font-normal">
                        <Link href={`/h/${h.id}/team`} className="block font-semibold text-text-primary hover:underline">{h.title}</Link>
                        <span className="block text-[11px] text-text-muted">
                          {h.stage === "building" ? "Building" : "Registered"}
                          {h.submissionDueAt && ` · due ${shortDate(h.submissionDueAt)}`}
                        </span>
                        {nobody && (
                          <span className="mt-1 flex items-center gap-1 text-[11px] font-medium text-urgency-warning">
                            <Icon name="warning-circle" size={13} /> Nobody accountable
                          </span>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-default">
                {members.map((m) => (
                  <tr key={m.id}>
                    <th scope="row" className="sticky left-0 bg-bg-surface px-5 py-3 font-medium whitespace-nowrap text-text-primary">
                      <Link href={`/team/${m.id}`} className="inline-flex items-center gap-2.5 hover:underline">
                        <span className="grid size-6 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-brand-primary" aria-hidden>
                          {initials(m.name)}
                        </span>
                        {m.name}
                      </Link>
                    </th>
                    {work.hackathons.map((h) => {
                      const c = cell(m.id, h.id);
                      return (
                        <td key={h.id} className="px-3 py-3">
                          {c ? (
                            <span className="inline-flex items-center gap-1.5">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                  c.accountable ? "bg-brand-primary text-text-inverse" : "bg-brand-soft text-brand-primary"
                                }`}
                              >
                                {ROLE_LABEL[c.role]}
                              </span>
                              {c.accountable && <Accountable />}
                            </span>
                          ) : (
                            <span className="text-text-muted"><span aria-hidden>—</span><span className="sr-only">Not on this team</span></span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {unaccountable.length > 0 && (
            <div className="flex items-center gap-2 border-t border-border-default bg-urgency-warning-soft px-5 py-3 text-[13px] font-medium text-urgency-warning">
              <Icon name="warning-circle" size={16} className="shrink-0" />
              <span>Needs an accountable owner: {unaccountable.map((h) => h.title).join(", ")}</span>
            </div>
          )}
        </>
      )}
    </section>
  );
}
