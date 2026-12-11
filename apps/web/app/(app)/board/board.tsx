"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition, type DragEvent } from "react";
import { BOARD_STAGES, type BoardCardDto, type BoardDto, type HackathonResult, type Stage } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { MatchClock } from "@/components/match-clock";
import { AskDialog, Menu } from "@/components/stage";
import { StatusMessage } from "@/components/status-message";
import { RESULT_META as RESULT, STAGE_NAME as NAME, askFor, type AskKind, type MoveOpts } from "@/lib/stage";
import { clockTime, countdown, isUrgent, shortDate } from "@/lib/time";
import { moveCard } from "@/lib/actions";

type Column = (typeof BOARD_STAGES)[number] | "skipped";
type Move = { id: string; to: Column; result?: HackathonResult };
type Ask = { card: BoardCardDto; kind: AskKind };

const DOT_CLASS: Record<Column, string> = {
  interested: "bg-stage-considering",
  registered: "bg-stage-signed-up",
  building: "bg-stage-building",
  submitted: "bg-stage-submitted",
  results: "bg-stage-done",
  skipped: "bg-stage-discovered",
};

const HINT: Record<Column, string> = {
  interested: "Picked from Discover. Decide: register or skip.",
  registered: "Team and roles set; the task list starts here.",
  building: "The match clock runs to submission.",
  submitted: "Drag here after you hit submit.",
  results: "Won, finalist or participated, plus a retro.",
  skipped: "Skipped hackathons. Drag one back to reconsider it.",
};
const DUE: Record<string, string> = { registration: "Sign-up", submission: "Submit", judging: "Judging" };
const CARD = "application/x-hackops-card";

const initials = (name: string) => name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

function apply(board: BoardDto, m: Move): BoardDto {
  const next = Object.fromEntries(Object.entries(board).map(([k, v]) => [k, v.filter((c) => c.id !== m.id)])) as BoardDto;
  const card = Object.values(board).flat().find((c) => c.id === m.id);
  if (card && next[m.to as keyof BoardDto]) next[m.to as keyof BoardDto]!.unshift({ ...card, stage: m.to, result: m.result ?? null });
  return next;
}

export function Board({ board }: { board: BoardDto }) {
  const [shown, addMove] = useOptimistic(board, apply);
  const [, startTransition] = useTransition();
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<Column | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const columns = Object.keys(shown) as Column[];

  function commit(card: BoardCardDto, to: Column, opts: MoveOpts = {}) {
    setStatus(null);
    startTransition(async () => {
      addMove({ id: card.id, to, result: opts.result });
      const r = await moveCard(card.id, to as Stage, opts);
      setStatus(r.error ? { text: `Couldn't move ${card.title} to ${NAME[to]}: ${r.error}`, error: true } : { text: `${card.title} moved to ${NAME[to]}.` });
    });
  }

  function request(card: BoardCardDto, to: Column) {
    if (card.stage === to) return;
    const kind = askFor(card.stage, to);
    if (kind) return setAsk({ card, kind });
    commit(card, to);
  }

  const find = (id: string) => Object.values(shown).flat().find((c) => c.id === id);
  const drop = (to: Column) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const card = find(e.dataTransfer.getData(CARD));
    if (card) request(card, to);
  };

  return (
    <>
      <StatusMessage text={status?.text} error={status?.error} collapseWhenEmpty />
      <div className="-mx-4 overflow-x-auto px-4 pb-3 max-sm:snap-x max-sm:snap-mandatory max-sm:scroll-px-4 sm:mx-0 sm:px-0">
        <ol
          className="grid gap-3.5 [--col:minmax(224px,1fr)] max-sm:[--col:80vw]"
          style={{ gridTemplateColumns: `repeat(${columns.length}, var(--col))` }}
          aria-label="Stages"
        >
          {columns.map((col) => {
            const cards = shown[col as keyof BoardDto] ?? [];
            return (
              <li
                key={col}
                className={`flex min-h-[260px] snap-start flex-col rounded-[14px] bg-bg-sunken/80 p-3 transition-colors duration-150 ${
                  over === col ? "ring-2 ring-brand-primary" : ""
                }`}
                onDragOver={(e) => {
                  if (!e.dataTransfer.types.includes(CARD)) return;
                  e.preventDefault();
                  if (over !== col) setOver(col);
                }}
                onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
                onDrop={drop(col)}
              >
                <h2 className="mb-3 flex items-center gap-2 px-1 text-[13px] font-semibold text-text-primary">
                  <span className={`size-2 shrink-0 rounded-full ${DOT_CLASS[col]}`} aria-hidden />
                  <span className="flex-1">{NAME[col]}</span>
                  <span className="font-mono text-[12px] font-medium text-text-muted tabular-nums">{cards.length}</span>
                </h2>
                <ul
                  aria-label={`${NAME[col]}, ${cards.length} hackathon${cards.length === 1 ? "" : "s"}`}
                  className="flex flex-1 flex-col gap-2.5"
                >
                  {cards.map((c) => (
                    <Card
                      key={c.id}
                      card={c}
                      columns={columns}
                      dragging={dragId === c.id}
                      onDrag={(id) => {
                        setDragId(id);
                        if (!id) setOver(null);
                      }}
                      onMove={(to) => request(c, to)}
                    />
                  ))}
                  {cards.length === 0 && (
                    <li className="flex flex-col items-center justify-center gap-1.5 rounded-[10px] border border-dashed border-border-strong p-5 text-center text-[13px] leading-snug text-text-muted">
                      <Icon name="upload" size={18} />
                      <span>{HINT[col]}</span>
                    </li>
                  )}
                </ul>
              </li>
            );
          })}
        </ol>
      </div>
      {ask && (
        <AskDialog
          kind={ask.kind}
          title={ask.card.title}
          decisionNote={ask.card.decisionNote}
          onClose={() => setAsk(null)}
          onConfirm={(to, opts) => {
            setAsk(null);
            commit(ask.card, to as Column, opts);
          }}
        />
      )}
    </>
  );
}

function Card({
  card: c, columns, dragging, onDrag, onMove,
}: {
  card: BoardCardDto; columns: Column[]; dragging: boolean;
  onDrag: (id: string | null) => void; onMove: (to: Column) => void;
}) {
  const due = c.nextDeadline;
  const live = c.stage === "building" && due?.kind === "submission";
  const pct = c.progress.total ? Math.round((c.progress.done / c.progress.total) * 100) : 0;
  const urgent = due ? isUrgent(due.at) : false;

  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(CARD, c.id);
        e.dataTransfer.effectAllowed = "move";
        onDrag(c.id);
      }}
      onDragEnd={() => onDrag(null)}
      className={`group relative flex cursor-grab flex-col gap-2.5 rounded-[10px] border border-border-default bg-bg-surface p-3.5 shadow-[0_1px_2px_rgba(18,20,24,0.04)] transition-[border-color,opacity] duration-150 hover:border-border-strong active:cursor-grabbing ${
        dragging ? "opacity-40" : ""
      }`}
    >
      <div className="flex items-start gap-2">
        <Link
          href={`/h/${c.id}`}
          draggable={false}
          className="min-w-0 flex-1 text-[14px] leading-5 font-semibold text-text-primary text-balance after:absolute after:inset-0 after:rounded-[10px] hover:underline"
        >
          {c.title}
        </Link>
        {c.result && (
          <span
            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${RESULT[c.result].cls}`}
            role="img"
            aria-label={RESULT[c.result].word}
          >
            {RESULT[c.result].word}
          </span>
        )}
      </div>

      {live ? (
        <div className="rounded-[6px] bg-urgency-critical-soft px-2.5 py-1.5">
          <MatchClock to={due.at} tone="light" compact />
        </div>
      ) : due ? (
        <div className="flex flex-col gap-1">
          <span
            className={`inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-medium ${
              urgent ? "bg-urgency-critical text-text-inverse" : "bg-urgency-calm-soft text-urgency-calm"
            }`}
            suppressHydrationWarning
          >
            <Icon name={urgent ? "warning-circle" : "clock"} size={12} />
            {DUE[due.kind] ?? "Due"} in {countdown(due.at)}
          </span>
          <span className="font-mono text-[11px] text-text-muted">
            {shortDate(due.at)} · {clockTime(due.at)} MYT
          </span>
        </div>
      ) : (
        c.stage !== "results" && c.stage !== "skipped" && <p className="text-[12px] text-text-muted">No upcoming deadline listed</p>
      )}

      {c.progress.total > 0 && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-text-muted">Tasks</span>
            <span className="font-mono font-medium text-text-primary tabular-nums">
              {c.progress.done}/{c.progress.total}
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-bg-sunken" aria-hidden>
            <div className="h-full rounded-full bg-text-primary" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}

      {/* Controls sit above the card-wide link (relative z-10) so they stay clickable. */}
      <div className="relative z-10 flex items-center gap-1.5 pt-0.5">
        {c.owner && (
          <span
            className="grid size-6 place-items-center rounded-full bg-brand-soft text-[10px] font-semibold text-brand-primary"
            title={c.owner.name}
          >
            <span aria-hidden>{initials(c.owner.name)}</span>
            <span className="sr-only">Owner: {c.owner.name}</span>
          </span>
        )}
        <Menu
          id={c.id}
          label={<Icon name="more" size={16} />}
          ariaLabel={`Move ${c.title}`}
          heading="Move to"
          buttonClass="ml-auto text-text-muted hover:bg-bg-sunken hover:text-text-primary"
          items={columns.filter((col) => col !== c.stage).map((col) => ({ key: col, label: NAME[col], onSelect: () => onMove(col) }))}
        />
      </div>
    </li>
  );
}
