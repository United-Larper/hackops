"use client";

import { useState, useTransition } from "react";
import { ROLES, type MemberDto, type MemberInput, type Role } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { StatusMessage } from "@/components/status-message";
import { saveMember } from "@/lib/actions";
import { initials, ROLE_LABEL } from "@/lib/format";

const SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;

/** Edit a member. Sign-up fields (organisation, T-shirt, dietary) feed phase 09's sign-up assist. */
export function MemberForm({ member }: { member: MemberDto }) {
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, start] = useTransition();

  function submit(fd: FormData) {
    const str = (k: string) => fd.get(k)?.toString().trim() || null;
    const fields: MemberInput = {
      name: str("name") ?? "",
      email: str("email"),
      githubUrl: str("githubUrl"),
      linkedinUrl: str("linkedinUrl"),
      skills: (str("skills") ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter((s, i, all) => s && all.findIndex((x) => x.toLowerCase() === s.toLowerCase()) === i),
      preferredRoles: fd.getAll("roles") as Role[],
      organisation: str("organisation"),
      tshirtSize: str("tshirtSize") as MemberInput["tshirtSize"],
      dietary: str("dietary"),
    };
    start(async () => {
      const r = await saveMember(member.id, fields);
      setStatus(r.error ? { text: r.error, error: true } : { text: "Saved." });
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
      className="surface-card flex flex-col gap-5 p-6"
    >
      <div className="flex items-center gap-3.5">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand-soft font-display text-base font-bold text-brand-primary" aria-hidden>
          {initials(member.name)}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[17px] font-semibold text-text-primary">Profile</h2>
          <p className="text-[12px] text-text-muted">Shown on your team page and registration autofill</p>
        </div>
        <button disabled={pending} className="btn btn-primary btn-sm">
          {pending ? "Saving…" : "Save"}
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field-label sm:col-span-2">
          Name
          <input name="name" required maxLength={120} defaultValue={member.name} autoComplete="off" className="field" />
        </label>
        <label className="field-label">
          Email
          <input name="email" type="email" defaultValue={member.email ?? ""} autoComplete="off" className="field" />
        </label>
        <label className="field-label">
          Organisation
          <input name="organisation" maxLength={200} defaultValue={member.organisation ?? ""} placeholder="University or employer" className="field" />
        </label>
        <label className="field-label">
          GitHub
          <input name="githubUrl" type="url" defaultValue={member.githubUrl ?? ""} placeholder="https://github.com/…" className="field" />
        </label>
        <label className="field-label">
          LinkedIn
          <input name="linkedinUrl" type="url" defaultValue={member.linkedinUrl ?? ""} placeholder="https://linkedin.com/in/…" className="field" />
        </label>
        <label className="field-label sm:col-span-2">
          Skills
          <input name="skills" defaultValue={member.skills.join(", ")} placeholder="React, Python, Figma" className="field" />
          <span className="text-[12px] font-normal text-text-muted">Separate with commas. The workspace uses these to spot skill gaps.</span>
        </label>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-[13px] font-medium text-text-secondary">Preferred roles</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {ROLES.map((r) => (
            <label key={r} className="flex min-h-9 items-center gap-2 text-[14px] text-text-primary">
              <input type="checkbox" name="roles" value={r} defaultChecked={member.preferredRoles.includes(r)} className="size-4 accent-[var(--brand-primary)]" />
              {ROLE_LABEL[r]}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 border-t border-border-default pt-4 sm:grid-cols-2">
        <label className="field-label">
          T-shirt size
          <select name="tshirtSize" defaultValue={member.tshirtSize ?? ""} className="field">
            <option value="">Not set</option>
            {SIZES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </label>
        <label className="field-label">
          Dietary needs
          <input name="dietary" maxLength={200} defaultValue={member.dietary ?? ""} placeholder="Vegetarian, halal, none" className="field" />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-bg-sunken px-3.5 py-2.5 text-[12px] text-text-secondary sm:col-span-2">
          <span>Contact &amp; sign-up fields are used only for registration autofill.</span>
          <span className="inline-flex items-center gap-1 rounded-full bg-bg-inverse px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-text-inverse uppercase">
            <Icon name="lock" size={11} />
            Private · never on portfolio
          </span>
        </div>
      </div>

      <StatusMessage text={status?.text} error={status?.error} collapseWhenEmpty />
    </form>
  );
}
