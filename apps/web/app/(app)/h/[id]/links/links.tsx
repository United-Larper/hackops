"use client";

import { useState, useTransition } from "react";
import type { ProjectDto } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { StatusMessage } from "@/components/status-message";
import { createProject, linkProject, saveProjectLinks, type ProjectLinks } from "@/lib/actions";
import { PROJECT_LINKS } from "@/lib/format";

function useSave() {
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>, ok: string) =>
    start(async () => {
      const r = await fn();
      setMsg(r.error ? { text: r.error, error: true } : { text: ok });
    });
  const status = <StatusMessage text={msg?.text} error={msg?.error} collapseWhenEmpty />;
  return { run, pending, status };
}

/** Edit the linked project's links. The project is shared with any other hackathon it's linked to. */
export function LinksForm({ hackathonId, project, sharedWith }: { hackathonId: string; project: ProjectDto; sharedWith: number }) {
  const { run, pending, status } = useSave();
  return (
    <form
      className="flex flex-col gap-3"
      action={(fd) => {
        const links = Object.fromEntries(PROJECT_LINKS.map((l) => [l.key, String(fd.get(l.key)).trim() || null])) as ProjectLinks;
        run(() => saveProjectLinks(project.id, links), "Links saved.");
      }}
    >
      <div className="divide-y divide-border-default rounded-[10px] border border-border-default">
        {PROJECT_LINKS.map((l) => {
          const url = project[l.key];
          return (
            <label key={l.key} className="flex flex-col gap-1.5 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-text-secondary">{l.label}</span>
                {url ? (
                  <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12px] font-medium text-brand-primary hover:underline">
                    Open <Icon name="external" size={12} />
                  </a>
                ) : (
                  <span className="text-[11px] text-text-muted">Missing</span>
                )}
              </div>
              <input name={l.key} type="url" defaultValue={url ?? ""} placeholder={l.hint} className="field" />
            </label>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <button disabled={pending} className="btn btn-primary btn-sm">{pending ? "Saving…" : "Save links"}</button>
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => linkProject(hackathonId, null), "Project unlinked.")}
          className="text-[12px] font-medium text-text-muted underline hover:text-text-primary"
        >
          Unlink project
        </button>
        {status}
      </div>
      {sharedWith > 0 && (
        <p className="text-[12px] text-text-muted">
          {project.name} is also linked to {sharedWith} other hackathon{sharedWith === 1 ? "" : "s"}; link changes show there too.
        </p>
      )}
    </form>
  );
}

/** No project yet: link one the team already has, or create one here. */
export function PickProject({ hackathonId, projects, suggested }: { hackathonId: string; projects: ProjectDto[]; suggested: string }) {
  const { run, pending, status } = useSave();
  return (
    <div className="flex flex-col gap-4">
      {projects.length > 0 && (
        <form
          action={(fd) => run(() => linkProject(hackathonId, String(fd.get("project"))), "Project linked.")}
          className="surface-card flex flex-col gap-3 p-5"
        >
          <h2 className="font-display text-[17px] font-semibold text-text-primary">Link an existing project</h2>
          <label className="field-label">
            Project
            <select name="project" required className="field">
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <button disabled={pending} className="btn btn-primary btn-sm self-start">Link project</button>
        </form>
      )}
      <form
        action={(fd) => run(() => createProject(hackathonId, String(fd.get("name")).trim(), String(fd.get("repo")).trim() || null), "Project created and linked.")}
        className="surface-card flex flex-col gap-3 p-5"
      >
        <h2 className="font-display text-[17px] font-semibold text-text-primary">Start a new project</h2>
        <label className="field-label">
          Name
          <input name="name" required maxLength={200} defaultValue={suggested} className="field" />
        </label>
        <label className="field-label">
          Repository <span className="font-normal text-text-muted">(optional)</span>
          <input name="repo" type="url" placeholder="https://github.com/…" className="field" />
        </label>
        <button disabled={pending} className="btn btn-secondary btn-sm self-start">Create and link</button>
      </form>
      {status}
    </div>
  );
}
