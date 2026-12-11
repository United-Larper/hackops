"use client";

import { useState, useTransition } from "react";
import { StatusMessage } from "@/components/status-message";
import { answerAgent } from "@/lib/actions";

type Request = { clientId: string; redirectUri: string; codeChallenge: string; state?: string };

/** Connect or Cancel. Either way the browser goes back to the agent, which finishes (or stops) on its own. */
export function ConnectForm({ request, back }: { request: Request; back: string }) {
  const [pending, start] = useTransition();
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [error, setError] = useState<string>();
  const send = (approve: boolean) =>
    start(async () => {
      setAnswer(approve);
      const r = await answerAgent(request, approve);
      if (r?.error) setError(r.error);
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <button onClick={() => send(true)} disabled={pending} className="btn btn-primary min-h-11 flex-1 text-[15px]">
          {pending && answer ? "Connecting" : "Connect"}
        </button>
        <button onClick={() => send(false)} disabled={pending} className="btn btn-ghost min-h-11 px-5 text-[15px]">
          {pending && answer === false ? "Cancelling" : "Cancel"}
        </button>
      </div>
      <p className="text-[13px] leading-relaxed text-muted">Then your browser goes back to {back}.</p>
      <StatusMessage text={error} error={Boolean(error)} collapseWhenEmpty className="font-medium" />
    </div>
  );
}
