"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Icon } from "@/components/icon";
import { refreshDiscovery, type RefreshState } from "./actions";

export function RefreshButton() {
  const [state, action, pending] = useActionState<RefreshState, FormData>(refreshDiscovery, null);
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      <p role="status" aria-live="polite" className={`text-[13px] ${state?.failed ? "text-urgency-critical" : "text-text-muted"}`}>
        {pending ? "Checking Devpost, MLH and the Malaysian list…" : state?.message}
      </p>
      <button disabled={pending} className="btn btn-secondary disabled:opacity-60">
        <Icon name="arrow-clockwise" size={16} className={pending ? "animate-spin" : ""} />
        {pending ? "Refreshing" : "Refresh"}
      </button>
    </form>
  );
}

const CHOICES = [
  { stage: "interested", word: "Interested", hint: "Move it to the board" },
  { stage: "skipped", word: "Skip", hint: "Hide it from Discover" },
] as const;

/** One "Decide" button per row that opens Interested / Skip. Closes on Escape or a click outside. */
export function DecideMenu({ id, action }: { id: string; action: (fd: FormData) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`decide-${id}`}
        onClick={() => setOpen((o) => !o)}
        className="btn btn-primary btn-sm px-3"
      >
        <Icon name="chevron-right" size={14} />
        Decide
      </button>
      {open && (
        <form
          id={`decide-${id}`}
          action={action}
          className="absolute left-0 z-10 mt-1.5 flex w-56 flex-col rounded-[10px] border border-border-strong bg-bg-surface p-1.5 shadow-lg lg:right-0 lg:left-auto"
        >
          <input type="hidden" name="id" value={id} />
          {CHOICES.map((c) => (
            <Choice key={c.stage} {...c} />
          ))}
        </form>
      )}
    </div>
  );
}

/** A menu choice: submits its stage with the form, disabled while the move is saving. */
function Choice({ stage, word, hint }: (typeof CHOICES)[number]) {
  const { pending } = useFormStatus();
  return (
    <button
      name="stage"
      value={stage}
      disabled={pending}
      className="flex min-h-11 flex-col items-start justify-center rounded-[6px] px-3 py-1.5 text-left transition-colors hover:bg-bg-sunken disabled:opacity-50"
    >
      <span className="text-[13px] font-semibold text-text-primary">{word}</span>
      <span className="text-[12px] text-text-muted">{hint}</span>
    </button>
  );
}
