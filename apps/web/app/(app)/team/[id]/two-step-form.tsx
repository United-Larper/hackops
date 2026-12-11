"use client";

import { useActionState, useState, useTransition } from "react";
import { StatusMessage } from "@/components/status-message";
import { setTwoStep, startTwoStep } from "@/lib/actions";

/**
 * Shown only on your own page. On: signing in also asks for a 6-digit code from an authenticator app.
 * The parent keys this by `on`, so the form starts fresh after turning it on or off.
 */
export function TwoStepForm({ on }: { on: boolean }) {
  const [state, action, pending] = useActionState(setTwoStep, {});
  const [setup, setSetup] = useState<{ secret?: string; uri?: string; error?: string }>({});
  const [starting, start] = useTransition();

  return (
    <section aria-labelledby="two-step-h" className="surface-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 id="two-step-h" className="font-display text-[17px] font-semibold text-text-primary">Two-step verification</h2>
        <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${on ? "bg-check-pass-soft text-check-pass" : "bg-bg-sunken text-text-muted"}`}>
          {on ? "On" : "Off"}
        </span>
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-text-secondary">
        {on
          ? "On. Signing in asks for a code from your authenticator app."
          : "Off. Turn it on so your password alone can't sign in as you. Works with any authenticator app."}
      </p>

      {!on && !setup.secret && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" disabled={starting} onClick={() => start(async () => setSetup(await startTwoStep()))} className="btn btn-secondary btn-sm">
            {starting ? "Making a key…" : "Set up"}
          </button>
          <StatusMessage text={setup.error} error={Boolean(setup.error)} collapseWhenEmpty className="font-medium" />
        </div>
      )}

      {(on || setup.secret) && (
        <form action={action} className="mt-3.5 flex flex-col gap-3">
          {setup.secret && (
            <>
              <input type="hidden" name="secret" value={setup.secret} />
              <div className="flex flex-col gap-1 text-[13px] font-medium text-text-primary">
                Add this key to your authenticator app
                <code className="rounded-[10px] border border-border-default bg-bg-sunken px-3 py-2 font-mono text-[14px] tracking-[0.08em] break-all">
                  {setup.secret.match(/.{1,4}/g)!.join(" ")}
                </code>
                <a href={setup.uri} className="text-[12px] font-semibold text-brand-primary underline underline-offset-2">On this phone? Open it in the app</a>
              </div>
            </>
          )}
          <input type="email" name="username" autoComplete="username" hidden readOnly />
          <label className="field-label">
            Your password
            <input name="password" type="password" required autoComplete="current-password" maxLength={200} className="field" />
          </label>
          <label className="field-label">
            Code from the app
            <input name="code" required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} className="field font-mono tracking-[0.2em] tabular-nums" />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button disabled={pending} className={on ? "btn btn-danger btn-sm" : "btn btn-primary btn-sm"}>{pending ? "Saving…" : on ? "Turn off" : "Turn on"}</button>
            <StatusMessage text={state.error} error={Boolean(state.error)} collapseWhenEmpty className="font-medium" />
          </div>
          {!on && <p className="text-[12px] text-text-muted">Turning it on signs you out everywhere else. Lost your phone? A teammate&apos;s set-password turns it off.</p>}
        </form>
      )}
    </section>
  );
}
