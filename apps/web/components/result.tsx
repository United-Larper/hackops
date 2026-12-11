import type { HackathonResult } from "@hackops/shared";
import { RESULT_META } from "@/lib/stage";

/** One result as a W / F / P chip, or a dashed square while awaiting result. */
export function ResultSquare({ result }: { result: HackathonResult | null }) {
  if (!result) {
    return (
      <span className="size-6 shrink-0 rounded-[6px] border border-dashed border-border-strong">
        <span className="sr-only">Awaiting result</span>
      </span>
    );
  }
  return (
    <span className={`grid size-6 shrink-0 place-items-center rounded-[6px] font-mono text-[12px] font-semibold ${RESULT_META[result].cls}`}>
      <span aria-hidden>{RESULT_META[result].letter}</span>
      <span className="sr-only">{RESULT_META[result].word}</span>
    </span>
  );
}
