import { unstable_rethrow } from "next/navigation";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import type { AgentGrantDto, MeDto, MemberDto, TeamDto } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { api, ApiError } from "@/lib/api";
import { logout } from "@/lib/actions";
import { initials } from "@/lib/workspace";
import { Agents } from "./agents";
import { Bookmarklet } from "./bookmarklet";
import { TeamForm } from "./team-form";

export const metadata: Metadata = { title: "Settings" };

const SIGNUP_FIELDS = [
  ["email", "Email"],
  ["organisation", "Organisation"],
  ["githubUrl", "GitHub"],
  ["linkedinUrl", "LinkedIn"],
  ["tshirtSize", "T-shirt"],
  ["dietary", "Dietary"],
] as const satisfies readonly (readonly [keyof MemberDto, string])[];

export default async function SettingsPage() {
  let team: TeamDto | null = null;
  let me: MeDto | null = null;
  let members: MemberDto[] = [];
  let agents: AgentGrantDto[] = [];
  let error: string | null = null;
  try {
    [team, members, me, agents] = await Promise.all([
      api<TeamDto | null>("/team"), api<MemberDto[]>("/members"), api<MeDto>("/auth/me"), api<AgentGrantDto[]>("/me/agents"),
    ]);
  } catch (e) {
    unstable_rethrow(e);
    error = e instanceof ApiError ? e.message : "Couldn't load the settings.";
  }
  // The bookmarklet, the calendar link and the agent command use this app's address: SITE_URL when hosted, else the one the browser used.
  const host = (await headers()).get("host") ?? "";
  const origin = process.env.SITE_URL?.replace(/\/$/, "") ?? (/^[\w.-]+(:\d+)?$/.test(host) ? `http://${host}` : "http://localhost:3200");
  const readyCount = members.reduce((n, m) => n + SIGNUP_FIELDS.filter(([k]) => Boolean(m[k])).length, 0);
  const missingCount = members.length * SIGNUP_FIELDS.length - readyCount;

  return (
    <>
      <PageHeader title="Settings" subtitle="Team-wide configuration · changes apply to all members" />

      {error ? (
        <EmptyState title="Settings unavailable">{error}</EmptyState>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start">
          <nav aria-label="Settings sections" className="hidden flex-col gap-1 lg:sticky lg:top-8 lg:flex">
            <a href="#team-h" className="flex items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] font-medium text-text-primary hover:bg-bg-surface">
              <Icon name="users-three" size={16} /> Team profile
            </a>
            <a href="#signup-h" className="flex items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] font-medium text-text-secondary hover:bg-bg-surface hover:text-text-primary">
              <Icon name="list-check" size={16} /> Sign-up readiness
            </a>
            <a href="#fill-h" className="flex items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] font-medium text-text-secondary hover:bg-bg-surface hover:text-text-primary">
              <Icon name="bookmark" size={16} /> Bookmarklet
            </a>
            <a href="#cal-h" className="flex items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] font-medium text-text-secondary hover:bg-bg-surface hover:text-text-primary">
              <Icon name="calendar-blank" size={16} /> Calendar feed
            </a>
            <a href="#agents-h" className="flex items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] font-medium text-text-secondary hover:bg-bg-surface hover:text-text-primary">
              <Icon name="bolt" size={16} /> Coding agents
            </a>
          </nav>

          <div className="flex max-w-4xl flex-col gap-6">
            {me && (
              <section aria-label="Your account" className="surface-card flex flex-wrap items-center gap-x-4 gap-y-2 p-4 md:hidden">
                <p className="min-w-0 flex-1 text-[14px] text-text-primary">
                  Signed in as <span className="font-semibold">{me.name}</span>
                </p>
                <Link href={`/team/${me.id}`} className="btn btn-subtle btn-sm">
                  Your details
                </Link>
                <form action={logout}>
                  <button className="btn btn-subtle btn-sm">Sign out</button>
                </form>
              </section>
            )}

            <section aria-labelledby="team-h" className="surface-card p-6">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 id="team-h" className="font-display text-[19px] font-semibold text-text-primary">Team profile</h2>
                  <p className="text-[13px] text-text-muted">Shown at the top of your public portfolio and used by sign-up autofill.</p>
                </div>
                <Link href="/portfolio" className="inline-flex items-center gap-1 text-[13px] font-medium text-brand-primary hover:underline">
                  Public portfolio <Icon name="external" size={13} />
                </Link>
              </div>
              <TeamForm team={team} />
            </section>

            <section aria-labelledby="signup-h" className="surface-card overflow-hidden">
              <div className="p-6 pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 id="signup-h" className="font-display text-[19px] font-semibold text-text-primary">Sign-up readiness</h2>
                    <p className="mt-0.5 text-[13px] text-text-muted">Details organisers ask for on registration forms, read by your bookmarklet.</p>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-bg-inverse px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-text-inverse uppercase">
                    <Icon name="lock" size={11} />
                    Private · never on portfolio
                  </span>
                </div>
                {members.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-check-pass-soft px-2.5 py-0.5 text-[11px] font-medium text-check-pass">
                      <Icon name="check" size={11} /> {readyCount} set
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-check-fail-soft px-2.5 py-0.5 text-[11px] font-medium text-check-fail">
                      <Icon name="x" size={11} /> {missingCount} missing
                    </span>
                  </div>
                )}
              </div>

              {members.length === 0 ? (
                <div className="border-t border-border-default p-6">
                  <EmptyState title="No members yet">
                    Add members in the database via CLI. Each person&apos;s email, organisation, links, T-shirt size and dietary needs show up here.
                  </EmptyState>
                </div>
              ) : (
                <div className="overflow-x-auto border-t border-border-default">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead className="bg-bg-sunken/70 text-[10px] font-semibold tracking-[0.06em] text-text-muted uppercase">
                      <tr className="border-b border-border-default">
                        <th scope="col" className="px-5 py-2.5">Member</th>
                        {SIGNUP_FIELDS.map(([, label]) => (
                          <th key={label} scope="col" className="px-3 py-2.5">{label}</th>
                        ))}
                        <th scope="col" className="px-4 py-2.5 text-right">Edit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-default">
                      {members.map((m) => (
                        <tr key={m.id}>
                          <th scope="row" className="px-5 py-3 font-medium whitespace-nowrap text-text-primary">
                            <span className="inline-flex items-center gap-2.5">
                              <span className="grid size-6 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-brand-primary" aria-hidden>
                                {initials(m.name)}
                              </span>
                              {m.name}
                            </span>
                          </th>
                          {SIGNUP_FIELDS.map(([key]) => {
                            const ok = Boolean(m[key]);
                            return (
                              <td key={key} className="px-3 py-3">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
                                    ok ? "bg-check-pass-soft text-check-pass" : "bg-check-fail-soft text-check-fail"
                                  }`}
                                >
                                  <Icon name={ok ? "check" : "x"} size={10} />
                                  {ok ? "Set" : "Missing"}
                                </span>
                              </td>
                            );
                          })}
                          <td className="px-4 py-3 text-right">
                            <Link href={`/team/${m.id}`} className="font-medium text-brand-primary hover:underline">
                              Edit
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section aria-labelledby="fill-h" className="surface-card p-6">
              <h2 id="fill-h" className="font-display text-[19px] font-semibold text-text-primary">Sign-up bookmarklet</h2>
              <div className="mt-3">
                {team ? (
                  <Bookmarklet origin={origin} token={me?.fillToken ?? null} />
                ) : (
                  <EmptyState title="Save the team profile first">
                    The bookmarklet fills registration forms from the team profile, so it appears once the profile above is saved.
                  </EmptyState>
                )}
              </div>
            </section>

            <section aria-labelledby="cal-h" className="surface-card p-6">
              <h2 id="cal-h" className="font-display text-[19px] font-semibold text-text-primary">Calendar feed</h2>
              {me?.fillToken ? (
                <div className="mt-3 flex flex-col gap-3">
                  <p className="text-[13px] leading-relaxed text-text-secondary">
                    Subscribe from Google Calendar, Apple Calendar, or Outlook. All deadlines are published in MYT.
                  </p>
                  <code className="block overflow-x-auto rounded-[10px] bg-bg-inverse px-4 py-3 font-mono text-[12px] text-text-inverse whitespace-nowrap">
                    {`${origin}/calendar.ics?token=${me.fillToken}`}
                  </code>
                  <p className="flex items-center gap-2 rounded-[10px] bg-urgency-warning-soft px-3.5 py-2.5 text-[12px] text-urgency-warning">
                    <Icon name="warning-circle" size={14} className="shrink-0" />
                    Anyone with this link can read your deadline feed (it never includes notes, emails, or sign-up fields). Rotate your secret above if it leaks.
                  </p>
                </div>
              ) : (
                <div className="mt-3">
                  <EmptyState title="Make your secret first">
                    The calendar link uses the same secret as your bookmarklet. Make the bookmarklet above and the link appears here.
                  </EmptyState>
                </div>
              )}
            </section>

            <section aria-labelledby="agents-h" className="surface-card p-6">
              <h2 id="agents-h" className="mb-3 font-display text-[19px] font-semibold text-text-primary">Coding agents</h2>
              <Agents origin={origin} agents={agents} />
            </section>
          </div>
        </div>
      )}
    </>
  );
}
