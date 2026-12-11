"use client";

import { useOptimistic, useState, useTransition } from "react";
import type { PrizeTrack, TrackFit, WorkspaceDto } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { StatusMessage } from "@/components/status-message";
import { importTracks, saveTracks } from "@/lib/actions";

type Track = WorkspaceDto["prizeTracks"][number];

const FIT: Record<TrackFit, { word: string; cls: string; hint: string }> = {
  fits: { word: "Fits", cls: "bg-check-pass-soft text-check-pass", hint: "names the project's tech" },
  maybe: { word: "Maybe", cls: "border border-border-strong bg-bg-surface text-text-primary", hint: "matches the event's categories, or is a placement prize" },
  no: { word: "No", cls: "bg-bg-sunken text-text-muted", hint: "no match" },
};

/** Prize tracks with the finder's verdict, the team's "entering" marks, and typing or importing tracks. */
export function PrizeTracks({ hackathonId, tracks, hasProject, canImport }: { hackathonId: string; tracks: Track[]; hasProject: boolean; canImport: boolean }) {
  const [shown, setShown] = useOptimistic(tracks);
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const save = (next: PrizeTrack[], ok: string) =>
    start(async () => {
      setShown(next.map((t) => ({ fit: "no", ...t }) as Track));
      const r = await saveTracks(hackathonId, next);
      setMsg(r.error ? { text: r.error, error: true } : { text: ok });
      if (!r.error) setAdding(false);
    });
  const fits = shown.filter((t) => t.fit === "fits").length;
  const maybe = shown.filter((t) => t.fit === "maybe").length;
  const entering = shown.filter((t) => t.entering).length;

  return (
    <section aria-labelledby="tracks-h" className="surface-card">
      <div className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 pt-4">
        <div className="min-w-0 flex-1">
          <h2 id="tracks-h" className="font-display text-[17px] font-semibold text-text-primary">Prize tracks</h2>
          {shown.length > 0 && (
            <p className="mt-0.5 text-[13px] text-text-muted">
              {hasProject ? (
                <>
                  Fits <Num>{fits}</Num>, maybe <Num>{maybe}</Num>, of <Num>{shown.length}</Num>
                </>
              ) : (
                <>Link a project on Links &amp; submission to match tracks</>
              )}
              {" · "}entering <Num>{entering}</Num>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canImport && (
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  setMsg({ text: "Reading the Devpost page" });
                  const r = await importTracks(hackathonId);
                  setMsg(r.error ? { text: r.error, error: true } : { text: "Imported from Devpost." });
                })
              }
              className="btn btn-secondary btn-sm"
            >
              <Icon name="arrow-clockwise" size={14} />
              Import from Devpost
            </button>
          )}
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            aria-expanded={adding}
            className="btn btn-secondary btn-sm"
          >
            <Icon name={adding ? "x" : "plus"} size={14} />
            {adding ? "Close" : "Add track"}
          </button>
        </div>
      </div>

      {shown.length === 0 ? (
        <p className="px-5 pt-2 pb-4 text-[14px] text-text-muted">No tracks listed yet.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border-default border-t border-border-default">
          {shown.map((t, i) => {
            const f = FIT[t.fit];
            return (
              <li key={`${t.name}-${i}`} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-x-3 px-5 py-2.5">
                <label className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={t.entering}
                    disabled={pending}
                    onChange={(e) => save(shown.map((x, j) => (j === i ? { ...x, entering: e.target.checked } : x)), e.target.checked ? `Entering ${t.name}.` : `Not entering ${t.name}.`)}
                    className="size-4 accent-[var(--brand-primary)]"
                  />
                  <span className="sr-only">Entering {t.name}</span>
                </label>
                <div className="min-w-0 py-1.5">
                  <p className="flex flex-wrap items-baseline gap-x-2 text-[14px] font-semibold text-text-primary">
                    {t.name}
                    {(t.prize || t.sponsor) && <span className="text-[12px] font-normal text-text-muted">{[t.prize, t.sponsor].filter(Boolean).join(" · ")}</span>}
                  </p>
                  {t.description && <p className="mt-0.5 max-w-[70ch] text-[13px] text-text-secondary">{t.description}</p>}
                </div>
                <div className="flex items-center gap-1 py-1">
                  <span title={f.hint} className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${f.cls}`}>
                    {f.word}
                    <span className="sr-only">: {f.hint}</span>
                  </span>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => save(shown.filter((_, j) => j !== i), `Removed ${t.name}.`)}
                    className="grid size-9 place-items-center rounded-[6px] text-text-muted hover:bg-bg-sunken hover:text-text-primary disabled:opacity-50"
                  >
                    <Icon name="x" size={15} label={`Remove ${t.name}`} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {adding && (
        <form
          className="grid gap-2.5 border-t border-border-default px-5 py-4 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]"
          action={(fd) => {
            const name = String(fd.get("name")).trim();
            if (!name) return;
            const prize = String(fd.get("prize")).trim() || null;
            const description = String(fd.get("description")).trim() || null;
            save([...shown, { name, prize, description, entering: false }], `Added ${name}.`);
          }}
        >
          <label className="field-label">
            Track
            <input name="name" required maxLength={200} placeholder="Best use of AI" className="field" />
          </label>
          <label className="field-label">
            Prize <span className="sr-only">(optional)</span>
            <input name="prize" maxLength={200} placeholder="Optional" className="field" />
          </label>
          <label className="field-label sm:col-span-2">
            What the judges look for <span className="sr-only">(optional)</span>
            <input name="description" maxLength={2000} placeholder="Optional; the finder matches tech named here" className="field" />
          </label>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <button disabled={pending} className="btn btn-primary btn-sm">
              <Icon name="plus" size={14} />
              Save track
            </button>
          </div>
        </form>
      )}
      <StatusMessage text={msg?.text} error={msg?.error} collapseWhenEmpty className="border-t border-border-default px-5 py-2.5" />
    </section>
  );
}

const Num = ({ children }: { children: number }) => <span className="font-mono font-semibold text-text-primary tabular-nums">{children}</span>;
