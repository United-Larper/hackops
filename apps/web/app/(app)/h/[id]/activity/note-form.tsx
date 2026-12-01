"use client";

import { useRef, useState, useTransition } from "react";
import { StatusMessage } from "@/components/status-message";
import { addNote } from "@/lib/actions";

const KINDS = ["Note", "Decision", "Blocker", "Idea"] as const;

/** A note for the activity feed, posted as the signed-in member; the kind is written as a prefix so the feed reads on its own. */
export function NoteForm({ hackathonId }: { hackathonId: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  return (
    <form
      ref={form}
      aria-label="Add a note"
      className="flex flex-col gap-3 rounded-[10px] border border-line bg-panel p-4 sm:p-5"
      action={(fd) =>
        start(async () => {
          const kind = String(fd.get("kind"));
          const body = String(fd.get("text")).trim();
          const r = await addNote(hackathonId, kind === "Note" ? body : `${kind}: ${body}`);
          setError(r.error ?? "");
          if (!r.error) form.current?.reset();
        })
      }
    >
      <label className="field-label">
        Add a note
        <textarea name="text" required rows={3} maxLength={3900} placeholder="A decision, a blocker, an idea…" className="field" />
      </label>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-medium text-muted">
          Kind
          <select name="kind" className="field w-auto">
            {KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
        </label>
        <button disabled={pending} className="btn btn-secondary">
          {pending ? "Posting" : "Post note"}
        </button>
        <StatusMessage text={error || null} error={Boolean(error)} collapseWhenEmpty className="font-medium" />
      </div>
    </form>
  );
}
