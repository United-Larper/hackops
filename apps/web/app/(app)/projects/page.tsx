import { unstable_rethrow } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import type { ProjectSummaryDto } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { EmptyState, PageHeader } from "@/components/shell/page-header";
import { api, ApiError } from "@/lib/api";
import { PROJECT_LINKS } from "@/lib/format";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage() {
  let projects: ProjectSummaryDto[] = [];
  let error: string | null = null;
  try {
    projects = await api<ProjectSummaryDto[]>("/projects");
  } catch (e) {
    unstable_rethrow(e);
    error = e instanceof ApiError ? e.message : "Couldn't load the projects.";
  }

  return (
    <>
      <PageHeader
        title="Projects"
        subtitle={
          projects.length > 0
            ? `Reusable builds across hackathons · ${projects.length} project${projects.length === 1 ? "" : "s"}`
            : "Reusable builds linked across hackathons"
        }
        action={
          <Link href="/projects/new" className="btn btn-primary">
            <Icon name="plus" size={16} /> New project
          </Link>
        }
      />
      {error ? (
        <EmptyState title="Projects unavailable">{error}</EmptyState>
      ) : projects.length === 0 ? (
        <EmptyState title="No projects yet">
          Add the projects the team builds, with repo, demo, video and slide links, then link each one to the hackathons it was entered in.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {projects.map((p) => {
            const missing = PROJECT_LINKS.filter((l) => !p[l.key]).map((l) => l.label.toLowerCase());
            return (
              <li key={p.id}>
                <Link
                  href={`/projects/${p.id}`}
                  className="surface-card flex h-full flex-col gap-3 p-5 transition-colors hover:border-border-strong"
                >
                  <div className="flex items-start gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-brand-soft text-brand-primary">
                      <Icon name="folder-simple" size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-display text-[19px] leading-6 font-semibold text-text-primary">{p.name}</h2>
                      <p className="text-[12px] text-text-muted">
                        {p.entries} {p.entries === 1 ? "hackathon" : "hackathons"}
                      </p>
                    </div>
                    {missing.length === 0 ? (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-check-pass-soft px-2.5 py-0.5 text-[11px] font-medium text-check-pass">
                        <Icon name="check" size={11} /> All links in
                      </span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-bg-sunken px-2.5 py-0.5 text-[11px] font-medium text-text-muted">
                        {missing.length} missing
                      </span>
                    )}
                  </div>

                  {p.description && <p className="line-clamp-2 text-[14px] leading-5 text-text-secondary">{p.description}</p>}

                  {p.tech.length > 0 && (
                    <ul className="flex flex-wrap gap-1.5">
                      {p.tech.map((t) => (
                        <li key={t} className="rounded-[6px] bg-bg-sunken px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                          {t}
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-auto flex items-center justify-between border-t border-border-default pt-3 text-[12px] text-text-muted">
                    <span>{missing.length === 0 ? "Ready for submission & portfolio" : `Missing: ${missing.join(", ")}`}</span>
                    <Icon name="chevron-right" size={15} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
