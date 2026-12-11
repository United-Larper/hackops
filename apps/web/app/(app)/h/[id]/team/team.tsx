"use client";

import { useState, useTransition } from "react";
import { ROLES, skillGaps, type AssignmentDto, type CategoryDto, type MemberDto, type Role } from "@hackops/shared";
import { Accountable } from "@/components/accountable";
import { Icon } from "@/components/icon";
import { StatusMessage } from "@/components/status-message";
import { saveTeam } from "@/lib/actions";
import { ROLE_LABEL as ROLE } from "@/lib/format";

type Pick = { on: boolean; role: Role };

export function TeamForm({
  hackathonId, meId, members, assignments, categories, teamSizeMax, clashes,
}: {
  hackathonId: string; meId: string; members: MemberDto[]; assignments: AssignmentDto[]; categories: CategoryDto[]; teamSizeMax: number | null;
  /** Per member: titles of their other active hackathons on overlapping dates. */
  clashes: Record<string, string[]>;
}) {
  // A new lineup starts with the signed-in member ticked: whoever saves it is accountable.
  const fromSaved = () =>
    Object.fromEntries(
      members.map((m) => {
        const a = assignments.find((x) => x.member.id === m.id);
        return [m.id, { on: a ? true : !assignments.length && m.id === meId, role: a?.role ?? m.preferredRoles[0] ?? "developer" }];
      }),
    ) as Record<string, Pick>;
  const [picks, setPicks] = useState(fromSaved);
  // A saved lineup stays locked until someone presses Edit team.
  const [editing, setEditing] = useState(assignments.length === 0);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, start] = useTransition();

  const chosen = members.filter((m) => picks[m.id].on);
  const lineup = editing
    ? chosen.map((m) => ({ role: picks[m.id].role, skills: m.skills }))
    : assignments.map((a) => ({ role: a.role, skills: members.find((m) => m.id === a.member.id)?.skills ?? [] }));
  const gaps = skillGaps(categories.map((c) => c.slug), lineup);
  const catName = (slug: string) => categories.find((c) => c.slug === slug)?.name ?? slug;
  const set = (id: string, p: Partial<Pick>) => setPicks((s) => ({ ...s, [id]: { ...s[id], ...p } }));

  function save() {
    if (chosen.length && !picks[meId]?.on) return setStatus({ text: "Add yourself: whoever saves the team is accountable for it.", error: true });
    start(async () => {
      const r = await saveTeam(hackathonId, chosen.map((m) => ({ memberId: m.id, role: picks[m.id].role })));
      if (r.error) return setStatus({ text: r.error, error: true });
      setStatus({ text: chosen.length ? "Team saved." : "Team cleared." });
      if (chosen.length) setEditing(false);
    });
  }

  function edit() {
    setPicks(fromSaved());
    setStatus(null);
    setEditing(true);
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(260px,340px)] lg:items-start">
      {!editing ? (
        <div className="flex flex-col gap-3">
          <p className="flex items-center gap-2 rounded-[10px] border border-border-default bg-bg-sunken/70 px-4 py-2.5 text-[13px] text-text-secondary">
            <Icon name="lock" size={15} className="shrink-0 text-text-muted" />
            Roster comes from the team (members are managed in the database via CLI). Here you assign roles for this hackathon only.
          </p>
          <ul className="surface-card divide-y divide-border-default" aria-label="The team">
            {assignments.map((a) => (
              <li key={a.member.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3.5">
                <span className="min-w-0 flex-1 text-[14px] font-semibold text-text-primary">{a.member.name}</span>
                <span className="rounded-full bg-bg-sunken px-2.5 py-0.5 text-[12px] font-medium text-text-secondary">{ROLE[a.role]}</span>
                {a.accountable && <Accountable />}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={edit} className="btn btn-secondary">
              Edit team
            </button>
            <StatusMessage text={status?.text} error={status?.error} collapseWhenEmpty />
          </div>
          <p className="text-[13px] text-text-muted">
            Whoever saves the team is accountable and becomes the hackathon&apos;s owner on the board.
            {teamSizeMax ? ` Teams of up to ${teamSizeMax} for this event.` : ""}
          </p>
        </div>
      ) : (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        className="flex flex-col gap-3"
      >
        <p className="flex items-center gap-2 rounded-[10px] border border-border-default bg-bg-sunken/70 px-4 py-2.5 text-[13px] text-text-secondary">
          <Icon name="lock" size={15} className="shrink-0 text-text-muted" />
          Roster comes from the team (members are managed in the database via CLI). Here you assign roles for this hackathon only.
        </p>
        <fieldset className="surface-card divide-y divide-border-default">
          <legend className="sr-only">Who's in and their role</legend>
          {members.map((m) => {
            const p = picks[m.id];
            return (
              <div key={m.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 px-5 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_160px] sm:items-center">
                <input
                  id={`on-${m.id}`}
                  type="checkbox"
                  checked={p.on}
                  onChange={(e) => set(m.id, { on: e.target.checked })}
                  className="mt-1 size-4 accent-[var(--brand-primary)] sm:mt-0"
                />
                <label htmlFor={`on-${m.id}`} className="min-w-0">
                  <span className="block text-[14px] font-semibold text-text-primary">
                    {m.name}
                    {m.id === meId && <span className="font-normal text-text-muted"> (you)</span>}
                  </span>
                  <span className="block truncate text-[12px] text-text-muted">{m.skills.join(" · ") || "No skills listed yet"}</span>
                  {p.on && clashes[m.id]?.length ? (
                    <span className="mt-1 flex items-start gap-1.5 text-[12px] font-medium text-urgency-warning">
                      <Icon name="warning-circle" size={15} className="mt-px shrink-0" />
                      Also on {clashes[m.id].join(", ")} on overlapping dates
                    </span>
                  ) : null}
                </label>
                <label className="col-start-2 flex items-center gap-2 text-[12px] text-text-muted sm:col-start-auto">
                  <span className="sm:sr-only">Role</span>
                  <select
                    value={p.role}
                    disabled={!p.on}
                    onChange={(e) => set(m.id, { role: e.target.value as Role })}
                    aria-label={`${m.name}'s role`}
                    className="field px-2.5 disabled:opacity-50"
                  >
                    {ROLES.map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
                  </select>
                </label>
              </div>
            );
          })}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending} className="btn btn-primary">
            {pending ? "Saving…" : "Save team"}
          </button>
          {assignments.length > 0 && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setEditing(false);
                setStatus(null);
              }}
              className="btn btn-ghost"
            >
              Cancel
            </button>
          )}
          <StatusMessage text={status?.text} error={status?.error} collapseWhenEmpty />
        </div>
        <p className="text-[13px] text-text-muted">
          You&apos;ll be accountable for this team and the hackathon&apos;s owner on the board.
          {teamSizeMax ? ` Max ${teamSizeMax} per team.` : ""}
          {teamSizeMax && chosen.length > teamSizeMax ? <strong className="text-urgency-critical"> {chosen.length} picked is over the limit.</strong> : null}
        </p>
      </form>
      )}

      <section aria-labelledby="gaps-h" aria-live="polite" className="surface-card p-5">
        <h2 id="gaps-h" className="font-display text-[17px] font-semibold text-text-primary">Gaps</h2>
        {lineup.length === 0 ? (
          <p className="mt-2 text-[14px] text-text-muted">Pick who&apos;s in to check roles and skills.</p>
        ) : gaps.roles.length === 0 && gaps.skills.length === 0 ? (
          <p className="mt-2 flex items-center gap-1.5 text-[14px] font-medium text-check-pass"><Icon name="check" size={16} /> Every role and category need is covered.</p>
        ) : (
          <ul className="mt-2.5 flex flex-col gap-2 text-[14px]">
            {gaps.roles.length > 0 && <li className="text-urgency-warning">No {gaps.roles.map((r) => ROLE[r].toLowerCase()).join(", ")} yet.</li>}
            {gaps.skills.map((g) => (
              <li key={g.category}>
                <span className="font-medium text-text-primary">{g.need}</span> <span className="text-text-muted">for {catName(g.category)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
