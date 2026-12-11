"use client";

import { useState, useTransition } from "react";
import type { TeamDto } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { StatusMessage } from "@/components/status-message";
import { saveTeamProfile } from "@/lib/actions";

/** The team row: what sign-up forms ask about the team. */
export function TeamForm({ team }: { team: TeamDto | null }) {
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, start] = useTransition();

  function submit(fd: FormData) {
    const str = (k: string) => fd.get(k)?.toString().trim() || null;
    const fields = {
      name: str("name") ?? "",
      pitch: str("pitch"),
    };
    start(async () => {
      const r = await saveTeamProfile(fields);
      setStatus(r.error ? { text: r.error, error: true } : { text: "Saved." });
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
      className="flex flex-col gap-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="field-label">
          Team name
          <input name="name" required maxLength={120} defaultValue={team?.name} autoComplete="off" className="field" />
        </label>
        <div className="field-label">
          Public portfolio path
          <div className="flex min-h-10 items-center rounded-[10px] border border-border-default bg-bg-sunken px-3 font-mono text-[13px] text-text-muted">
            /portfolio
          </div>
        </div>
        <label className="field-label sm:col-span-2">
          Pitch
          <textarea name="pitch" rows={3} maxLength={2000} defaultValue={team?.pitch ?? ""} className="field leading-relaxed" />
          <span className="text-[12px] font-normal text-text-muted">Two or three sentences on who the team is. Forms that ask about the team get this, and so does the public portfolio.</span>
        </label>
      </div>

      <p className="flex items-center justify-between gap-2 rounded-[10px] bg-bg-sunken px-3.5 py-2.5 text-[12px] text-text-muted">
        <span>Time zone: Asia/Kuala_Lumpur (MYT, UTC+8) — fixed for every member and every view</span>
        <Icon name="lock" size={13} className="shrink-0" />
      </p>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={pending} className="btn btn-primary">
          {pending ? "Saving…" : team ? "Save team profile" : "Create team profile"}
        </button>
        <StatusMessage text={status?.text} error={status?.error} collapseWhenEmpty />
      </div>
    </form>
  );
}
