import type { ProjectDetailDto, ProjectDto } from "@hackops/shared";
import { Suspense } from "react";
import { api } from "@/lib/api";
import { getWorkspace } from "@/lib/workspace";
import { CheckLoading, SubmissionCheck } from "./check";
import { LinksForm, PickProject } from "./links";

export default async function LinksTab({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const h = await getWorkspace(id);
  const [projects, detail] = await Promise.all([
    h.project ? Promise.resolve([] as ProjectDto[]) : api<ProjectDto[]>("/projects"),
    h.project ? api<ProjectDetailDto>(`/projects/${encodeURIComponent(h.project.id)}`) : null,
  ]);
  const sharedWith = detail ? detail.hackathons.length - 1 : 0;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(280px,0.85fr)] lg:items-start">
      <div>
        <Suspense fallback={<CheckLoading />}>
          <SubmissionCheck id={h.id} />
        </Suspense>
      </div>

      <div className="flex flex-col gap-5">
        {h.project ? (
          <section aria-labelledby="project-h" className="surface-card flex flex-col gap-4 p-5">
            <div>
              <h2 id="project-h" className="font-display text-[17px] font-semibold text-text-primary">{h.project.name}</h2>
              {h.project.description && <p className="mt-1 text-[13px] text-text-secondary">{h.project.description}</p>}
              {h.project.tech.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Tech">
                  {h.project.tech.map((t) => (
                    <li key={t} className="rounded-[6px] bg-bg-sunken px-2 py-0.5 text-[11px] font-medium text-text-secondary">
                      {t}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <LinksForm hackathonId={h.id} project={h.project} sharedWith={sharedWith} />
          </section>
        ) : (
          <PickProject hackathonId={h.id} projects={projects} suggested={`${h.title} entry`} />
        )}
      </div>
    </div>
  );
}
