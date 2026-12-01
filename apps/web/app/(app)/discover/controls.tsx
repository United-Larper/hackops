"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { Icon } from "@/components/icon";
import { refreshDiscovery, type RefreshState } from "./actions";

export function RefreshButton() {
  const [state, action, pending] = useActionState<RefreshState, FormData>(refreshDiscovery, null);
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-x-3 gap-y-1">
      <p role="status" aria-live="polite" className={`text-sm ${state?.failed ? "text-live-text" : "text-muted"}`}>
        {pending ? "Checking Devpost, MLH and the Malaysian list…" : state?.message}
      </p>
      <button disabled={pending} className="btn btn-primary disabled:opacity-60">
        <Icon name="arrow-clockwise" size={16} className={pending ? "animate-spin" : ""} />
        {pending ? "Refreshing" : "Refresh now"}
      </button>
    </form>
  );
}

/** Submit button for the Interested / Skip forms; disabled while the move is saving. */
export function DecideButton({ primary, children }: { primary?: boolean; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button disabled={pending} className={`btn ${primary ? "btn-secondary" : "btn-ghost"}`}>
      {children}
    </button>
  );
}
