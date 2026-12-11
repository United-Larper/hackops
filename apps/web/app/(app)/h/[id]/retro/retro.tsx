"use client";

import { useState, useTransition } from "react";
import { RESULTS, type HackathonResult, type Stage } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { StatusMessage } from "@/components/status-message";
import { saveRetro } from "@/lib/actions";
import { RESULT_META } from "@/lib/stage";

const blank = (v: FormDataEntryValue | null) => String(v ?? "").trim() || null;

export function RetroForm({
  hackathonId, stage, result, resultNote, wentWell, toChange,
}: {
  hackathonId: string; stage: Stage; result: HackathonResult | null; resultNote: string | null; wentWell: string | null; toChange: string | null;
}) {
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex max-w-4xl flex-col gap-5"
      action={(fd) =>
        start(async () => {
          const r = await saveRetro(hackathonId, stage, result, {
            result: (fd.get("result") as HackathonResult | null) ?? null,
            resultNote: blank(fd.get("resultNote")),
            retroWentWell: blank(fd.get("wentWell")),
            retroToChange: blank(fd.get("toChange")),
          });
          setMsg(r.error ? { text: r.error, error: true } : { text: "Retro saved." });
        })
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-border-default bg-bg-sunken/70 px-4 py-2.5">
        <p className="flex items-center gap-2 text-[13px] text-text-secondary">
          <Icon name="retro" size={15} className="shrink-0 text-text-muted" />
          Result placing is shown on the public portfolio; result notes and retro reflections stay private to the team.
        </p>
        <span className="inline-flex items-center gap-1 rounded-full bg-bg-inverse px-2.5 py-0.5 text-[10px] font-semibold tracking-[0.04em] text-text-inverse uppercase">
          <Icon name="lock" size={11} />
          Private notes
        </span>
      </div>

      <fieldset className="surface-card p-5">
        <legend className="font-display text-[17px] font-semibold text-text-primary">Result</legend>
        <p className="mt-1 text-[13px] text-text-muted">
          {stage === "results" ? "Changing the result updates your public record." : "Picking a result moves this hackathon to Results."}
        </p>
        <div className="mt-3 grid max-w-md grid-cols-3 gap-2.5">
          {RESULTS.map((r) => (
            <label
              key={r}
              className="flex min-h-20 cursor-pointer flex-col items-center justify-center gap-2 rounded-[10px] border border-border-default bg-bg-surface text-[13px] font-semibold transition-colors hover:border-border-strong has-[:checked]:border-brand-primary has-[:checked]:bg-brand-soft/40 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
            >
              <input type="radio" name="result" value={r} defaultChecked={result === r} className="sr-only" />
              <span className={`grid size-7 place-items-center rounded-[6px] font-mono text-sm font-semibold ${RESULT_META[r].cls}`} aria-hidden>
                {RESULT_META[r].letter}
              </span>
              {RESULT_META[r].word}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="surface-card flex flex-col gap-4 p-5">
        <label className="field-label">
          About the result (private)
          <textarea name="resultNote" rows={2} maxLength={2000} defaultValue={resultNote ?? ""} placeholder="Which track, what the judges said" className="field" />
        </label>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="field-label">
            What went well
            <textarea name="wentWell" rows={6} maxLength={4000} defaultValue={wentWell ?? ""} className="field" />
          </label>
          <label className="field-label">
            What to change next time
            <textarea name="toChange" rows={6} maxLength={4000} defaultValue={toChange ?? ""} className="field" />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button disabled={pending} className="btn btn-primary">
            {pending ? "Saving…" : "Save retro"}
          </button>
          <StatusMessage text={msg?.text} error={msg?.error} collapseWhenEmpty />
        </div>
      </div>
    </form>
  );
}
