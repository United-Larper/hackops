"use client";

import { useState, useTransition } from "react";
import type { AgentGrantDto } from "@hackops/shared";
import { StatusMessage } from "@/components/status-message";
import { disconnectAgent } from "@/lib/actions";
import { shortDate } from "@/lib/time";

/** How to connect, then the agents already connected, each with Disconnect. */
export function Agents({ origin, agents }: { origin: string; agents: AgentGrantDto[] }) {
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const disconnect = (a: AgentGrantDto) =>
    start(async () => {
      const r = await disconnectAgent(a.id);
      setStatus(r.error ? { text: r.error, error: true } : { text: `${a.name} disconnected. It has to sign in again to work here.` });
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-[10px] border border-line bg-panel px-5 py-5">
        <p className="max-w-[62ch] text-[15px] leading-relaxed text-muted">
          Work on your hackathons from Claude Code or another coding agent. Add HackOps once, then run <code className="font-semibold text-text">/mcp</code> and
          choose Authenticate: a browser opens here to approve it. It signs in as you, so nothing secret goes in its settings.
        </p>
        <code className="block overflow-x-auto rounded-md border border-line bg-panel-2 px-3 py-2 text-[13px] whitespace-nowrap">{`claude mcp add --transport http hackops ${origin}/mcp`}</code>
      </div>
      {agents.length === 0 ? (
        <p className="rounded-[10px] border border-dashed border-line px-5 py-4 text-[15px] text-muted">
          No agents connected yet. Agents you approve appear here, and you can disconnect each one.
        </p>
      ) : (
        <ul aria-label="Connected agents" className="divide-y divide-line rounded-[10px] border border-line bg-panel">
          {agents.map((a) => (
            <li key={a.id} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold [overflow-wrap:anywhere]">{a.name}</span>
                <span className="block text-[13px] text-muted" suppressHydrationWarning>
                  Connected <span className="font-display text-[15px] font-semibold tabular-nums">{shortDate(a.connectedAt)}</span> · last signed in{" "}
                  <span className="font-display text-[15px] font-semibold tabular-nums">{shortDate(a.lastUsedAt)}</span>
                </span>
              </span>
              <button onClick={() => disconnect(a)} disabled={pending} className="btn btn-subtle px-3.5">
                Disconnect<span className="sr-only"> {a.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <StatusMessage text={status?.text} error={status?.error} collapseWhenEmpty />
    </div>
  );
}
