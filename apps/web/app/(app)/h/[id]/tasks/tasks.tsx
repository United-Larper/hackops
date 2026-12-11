"use client";

import { useOptimistic, useRef, useState, useTransition, type DragEvent } from "react";
import type { MemberDto, TaskDto, TaskStatus } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { Menu } from "@/components/stage";
import { StatusMessage } from "@/components/status-message";
import { addTask, deleteTask, updateTask, type TaskFields } from "@/lib/actions";
import { MYT, isUrgent, shortDate } from "@/lib/time";

const COLS: { status: TaskStatus; name: string; dot: string; hint: string }[] = [
  { status: "todo", name: "To do", dot: "bg-stage-considering", hint: "Nothing waiting. Add a task above." },
  { status: "doing", name: "Doing", dot: "bg-stage-building", hint: "Drag a task here when someone starts it." },
  { status: "done", name: "Done", dot: "bg-stage-done", hint: "Finished tasks land here." },
];
const NAME = Object.fromEntries(COLS.map((c) => [c.status, c.name])) as Record<TaskStatus, string>;
const DRAG = "application/x-hackops-task";
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: MYT }) : "");
const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

export function TaskBoard({ hackathonId, tasks, members }: { hackathonId: string; tasks: TaskDto[]; members: MemberDto[] }) {
  const [shown, move] = useOptimistic(tasks, (list, m: { id: string; status: TaskStatus }) => list.map((t) => (t.id === m.id ? { ...t, status: m.status } : t)));
  const [, start] = useTransition();
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);
  const [editing, setEditing] = useState<TaskDto | null>(null);
  const byId = new Map(shown.map((t) => [t.id, t]));
  /** Titles of the tasks this one still waits on (blockers not done yet). */
  const waitingOn = (t: TaskDto) => t.blockedBy.flatMap((id) => (byId.get(id) && byId.get(id)!.status !== "done" ? [byId.get(id)!.title] : []));

  const report = (r: { error?: string }, ok: string) => setStatus(r.error ? { text: r.error, error: true } : { text: ok });
  const setTaskStatus = (t: TaskDto, to: TaskStatus) => {
    if (t.status === to) return;
    start(async () => {
      move({ id: t.id, status: to });
      report(await updateTask(hackathonId, t.id, { status: to }), `${t.title} moved to ${NAME[to]}.`);
    });
  };
  const drop = (to: TaskStatus) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const t = shown.find((x) => x.id === e.dataTransfer.getData(DRAG));
    if (t) setTaskStatus(t, to);
  };

  return (
    <div className="flex flex-col gap-4">
      <AddTask hackathonId={hackathonId} members={members} onDone={report} />
      <StatusMessage text={status?.text} error={status?.error} collapseWhenEmpty />
      <div className="-mx-4 overflow-x-auto px-4 pb-3 max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4 sm:mx-0 sm:px-0">
        <ol className="grid grid-cols-[repeat(3,minmax(240px,1fr))] gap-4 max-sm:grid-cols-[repeat(3,80vw)]" aria-label="Task statuses">
          {COLS.map((col) => {
            const list = shown.filter((t) => t.status === col.status);
            return (
              <li
                key={col.status}
                className={`flex min-h-[200px] snap-start flex-col rounded-[14px] bg-bg-sunken/80 p-3 transition-colors ${
                  over === col.status ? "ring-2 ring-brand-primary" : ""
                }`}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes(DRAG)) return;
                  e.preventDefault();
                  if (over !== col.status) setOver(col.status);
                }}
                onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
                onDrop={drop(col.status)}
              >
                <h2 className="mb-3 flex items-center gap-2 px-1 text-[13px] font-semibold text-text-primary">
                  <span className={`size-2 rounded-full ${col.dot}`} aria-hidden />
                  <span className="flex-1">{col.name}</span>
                  <span className="font-mono text-[12px] text-text-muted tabular-nums">{list.length}</span>
                </h2>
                <ul
                  aria-label={`${col.name}, ${list.length} task${list.length === 1 ? "" : "s"}`}
                  className="flex flex-1 flex-col gap-2"
                >
                  {list.map((t) => (
                    <TaskCard key={t.id} t={t} waiting={waitingOn(t)} onMove={(to) => setTaskStatus(t, to)} onEdit={() => setEditing(t)} />
                  ))}
                  {list.length === 0 && (
                    <li className="rounded-[10px] border border-dashed border-border-strong p-4 text-center text-[13px] text-text-muted">{col.hint}</li>
                  )}
                </ul>
              </li>
            );
          })}
        </ol>
      </div>
      {editing && (
        <EditTask
          t={editing}
          members={members}
          tasks={shown}
          onClose={() => setEditing(null)}
          onSave={(fields) =>
            start(async () => {
              setEditing(null);
              report(await updateTask(hackathonId, editing.id, fields), `${fields.title ?? editing.title} saved.`);
            })
          }
          onDelete={() =>
            start(async () => {
              setEditing(null);
              report(await deleteTask(hackathonId, editing.id), `${editing.title} removed.`);
            })
          }
        />
      )}
    </div>
  );
}

function TaskCard({ t, waiting, onMove, onEdit }: { t: TaskDto; waiting: string[]; onMove: (to: TaskStatus) => void; onEdit: () => void }) {
  const done = t.status === "done";
  const overdue = !done && t.dueAt && new Date(t.dueAt).getTime() < Date.now();
  const urgent = !done && t.dueAt && isUrgent(t.dueAt);
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG, t.id);
        e.dataTransfer.effectAllowed = "move";
      }}
      className="relative flex cursor-grab flex-col gap-2 rounded-[10px] border border-border-default bg-bg-surface p-3.5 shadow-[0_1px_2px_rgba(18,20,24,0.04)] transition-colors hover:border-border-strong active:cursor-grabbing"
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => onMove(done ? "todo" : "done")}
          aria-label={done ? `Mark ${t.title} to do` : `Mark ${t.title} done`}
          className={`mt-0.5 grid size-4 shrink-0 place-items-center rounded-[4px] border transition-colors ${
            done ? "border-text-primary bg-text-primary text-text-inverse" : "border-border-strong bg-bg-surface hover:border-brand-primary"
          }`}
        >
          {done && <Icon name="check" size={11} />}
        </button>
        <button onClick={onEdit} draggable={false} className={`min-w-0 flex-1 text-left text-[14px] leading-snug font-medium hover:underline ${done ? "text-text-muted line-through" : "text-text-primary"}`}>
          {t.title}
          <span className="sr-only">, edit</span>
        </button>
      </div>
      {!done && waiting.length > 0 && (
        <p className="flex items-start gap-1.5 text-[12px] leading-snug text-text-muted">
          <Icon name="clock" size={12} className="mt-0.5 shrink-0" />
          <span className="[overflow-wrap:anywhere]">Waiting on {waiting.join(", ")}</span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]">
        {t.assignee ? (
          <span className="inline-flex items-center gap-1.5 text-text-secondary">
            <span className="grid size-5 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-brand-primary" aria-hidden>
              {initials(t.assignee.name)}
            </span>
            {t.assignee.name.split(" ")[0]}
          </span>
        ) : (
          <span className="text-text-muted">Unassigned</span>
        )}
        {t.dueAt && (
          <span
            suppressHydrationWarning
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[11px] font-medium ${
              overdue || urgent ? "bg-urgency-critical-soft text-urgency-critical" : "bg-bg-sunken text-text-secondary"
            }`}
          >
            {(overdue || urgent) && <Icon name="warning-circle" size={11} />}
            {overdue ? "Overdue · " : ""}
            {shortDate(t.dueAt)}
          </span>
        )}
        <Menu
          id={t.id}
          label={<Icon name="more" size={15} />}
          ariaLabel={`Move ${t.title}`}
          heading="Move to"
          buttonClass="ml-auto min-h-7 px-1.5 text-text-muted hover:bg-bg-sunken hover:text-text-primary"
          items={COLS.filter((c) => c.status !== t.status).map((c) => ({ key: c.status, label: c.name, onSelect: () => onMove(c.status) }))}
        />
      </div>
    </li>
  );
}

function AddTask({ hackathonId, members, onDone }: { hackathonId: string; members: MemberDto[]; onDone: (r: { error?: string }, ok: string) => void }) {
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  return (
    <form
      ref={form}
      aria-label="Add a task"
      className="surface-card flex flex-wrap items-center gap-2 p-3"
      action={(fd) =>
        start(async () => {
          const title = String(fd.get("title")).trim();
          const r = await addTask(hackathonId, { title, assigneeId: String(fd.get("assignee")) || null, due: String(fd.get("due")) || null });
          if (!r.error) form.current?.reset();
          onDone(r, `${title} added.`);
        })
      }
    >
      <input name="title" required maxLength={200} aria-label="New task" placeholder="Add a task…" className="field min-w-56 flex-1" />
      <select name="assignee" aria-label="Assignee" className="field w-auto">
        <option value="">Unassigned</option>
        {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      <input name="due" type="date" aria-label="Due date (MYT)" title="Due date (MYT)" className="field w-auto" />
      <button disabled={pending} className="btn btn-primary">
        <Icon name="plus" size={15} /> {pending ? "Adding…" : "Add task"}
      </button>
    </form>
  );
}

function EditTask({
  t, members, tasks, onClose, onSave, onDelete,
}: {
  t: TaskDto; members: MemberDto[]; tasks: TaskDto[]; onClose: () => void; onSave: (f: TaskFields) => void; onDelete: () => void;
}) {
  const others = tasks.filter((x) => x.id !== t.id);
  return (
    <dialog
      ref={(el) => {
        if (el && !el.open) el.showModal();
      }}
      onClose={onClose}
      aria-labelledby="edit-h"
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-[14px] border border-border-default bg-bg-surface p-6 text-text-primary shadow-xl backdrop:bg-bg-inverse/60"
    >
      <h2 id="edit-h" className="font-display text-2xl font-semibold">Edit task</h2>
      <form
        className="mt-4 flex flex-col gap-3.5"
        onSubmit={(e) => {
          e.preventDefault();
          const fd = new FormData(e.currentTarget);
          const next: TaskFields = {};
          const title = String(fd.get("title")).trim();
          const assigneeId = String(fd.get("assignee")) || null;
          const due = String(fd.get("due"));
          if (title !== t.title) next.title = title;
          if (assigneeId !== (t.assignee?.id ?? null)) next.assigneeId = assigneeId;
          if (due !== day(t.dueAt)) next.due = due || null;
          const blockedByIds = fd.getAll("blockedBy").map(String);
          if (blockedByIds.length !== t.blockedBy.length || blockedByIds.some((id) => !t.blockedBy.includes(id))) next.blockedByIds = blockedByIds;
          if (Object.keys(next).length) onSave(next);
          else onClose();
        }}
      >
        <label className="field-label">
          Title
          <input name="title" required maxLength={200} defaultValue={t.title} className="field" />
        </label>
        <label className="field-label">
          Assignee
          <select name="assignee" defaultValue={t.assignee?.id ?? ""} className="field">
            <option value="">Unassigned</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </label>
        <label className="field-label">
          Due date (MYT)
          <input name="due" type="date" defaultValue={day(t.dueAt)} className="field" />
        </label>
        {others.length > 0 && (
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-sm font-semibold">Waits on</legend>
            <div className="flex max-h-44 flex-col gap-0.5 overflow-y-auto rounded-md border border-line px-2 py-1.5">
              {others.map((o) => (
                <label key={o.id} className="flex min-h-9 items-center gap-2.5 rounded px-1.5 text-[15px] hover:bg-panel-2">
                  <input type="checkbox" name="blockedBy" value={o.id} defaultChecked={t.blockedBy.includes(o.id)} className="size-4 shrink-0 accent-rail" />
                  <span className={`min-w-0 [overflow-wrap:anywhere] ${o.status === "done" ? "text-muted line-through decoration-1" : ""}`}>{o.title}</span>
                </label>
              ))}
            </div>
            <p className="text-[13px] text-muted">An agent only picks this task up once these are done.</p>
          </fieldset>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onDelete} className="btn btn-danger btn-sm">
            Remove task
          </button>
          <button type="button" onClick={onClose} className="btn btn-ghost ml-auto">
            Cancel
          </button>
          <button className="btn btn-primary">Save</button>
        </div>
      </form>
    </dialog>
  );
}
