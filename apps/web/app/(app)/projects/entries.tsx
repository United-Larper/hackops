"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { ProjectDetailDto, Stage } from "@hackops/shared";
import { ResultSquare } from "@/components/result";
import { StatusMessage } from "@/components/status-message";
import { linkProject } from "@/lib/actions";
import { STAGE_NAME } from "@/lib/stage";

export type Candidate = { id: string; title: string; stage: Stage; hasOther: boolean };

/** The hackathons a project was entered in, plus linking it to another one. Linking replaces that hackathon's current project. */
export function Entries({ project, candidates }: { project: ProjectDetailDto; candidates: Candidate[] }) {
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, start] = useTransition();
  const run = (hackathonId: string, projectId: string | null, ok: string) =>
    start(async () => {
      const r = await linkProject(hackathonId, projectId);
      setMsg(r.error ? { text: r.error, error: true } : { text: ok });
    });

  return (
    <section aria-labelledby="entries-h" className="surface-card flex flex-col gap-3 p-5">
      <h2 id="entries-h" className="font-display text-[17px] font-semibold text-text-primary">Hackathon history</h2>
      {project.hackathons.length === 0 ? (
        <p className="text-[14px] text-text-muted">Not linked to a hackathon yet. Link it below, or from a hackathon&apos;s Links &amp; submission tab.</p>
      ) : (
        <ol className="divide-y divide-border-default">
          {project.hackathons.map((h) => (
            <li key={h.id} className="flex items-center gap-3 py-2.5">
              {h.stage === "submitted" || h.stage === "results" ? <ResultSquare result={h.result} /> : <span className="size-6 shrink-0" aria-hidden />}
              <span className="min-w-0 flex-1">
                <Link href={`/h/${h.id}`} className="block truncate text-[14px] font-semibold text-text-primary hover:underline">{h.title}</Link>
                <span className="block text-[12px] text-text-muted">{STAGE_NAME[h.stage]}</span>
              </span>
              <button
                type="button"
                disabled={pending}
                onClick={() => run(h.id, null, `Unlinked from ${h.title}.`)}
                aria-label={`Unlink from ${h.title}`}
                className="btn btn-ghost btn-sm"
              >
                Unlink
              </button>
            </li>
          ))}
        </ol>
      )}
      {candidates.length > 0 && (
        <form
          action={(fd) => {
            const id = String(fd.get("hackathon"));
            run(id, project.id, `Linked to ${candidates.find((c) => c.id === id)?.title}.`);
          }}
          className="flex flex-col gap-2.5 border-t border-border-default pt-3"
        >
          <label className="field-label">
            Link to a hackathon
            <select name="hackathon" required className="field px-2.5">
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title} · {STAGE_NAME[c.stage]}
                  {c.hasOther ? " · replaces its project" : ""}
                </option>
              ))}
            </select>
          </label>
          <button disabled={pending} className="btn btn-secondary btn-sm self-start">
            Link project
          </button>
        </form>
      )}
      <StatusMessage text={msg?.text} error={msg?.error} collapseWhenEmpty />
    </section>
  );
}
