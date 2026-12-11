"use client";

import { useActionState } from "react";
import { Icon } from "@/components/icon";
import { StatusMessage } from "@/components/status-message";
import { changePassword } from "@/lib/actions";

/** Shown only on your own page. Your other sessions (another browser, a phone) are signed out. */
export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, {});
  return (
    <section aria-labelledby="password-h" className="surface-card p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 id="password-h" className="font-display text-[17px] font-semibold text-text-primary">Password</h2>
        <Icon name="lock" size={16} className="text-text-muted" />
      </div>
      <form action={action} key={state.done ? "done" : "form"} className="mt-3.5 flex flex-col gap-3">
        <input type="email" name="username" autoComplete="username" hidden readOnly />
        <label className="field-label">
          Current password
          <input name="current" type="password" required autoComplete="current-password" maxLength={200} className="field" />
        </label>
        <label className="field-label">
          New password
          <input name="next" type="password" required minLength={10} maxLength={200} autoComplete="new-password" aria-describedby="password-hint" className="field" />
        </label>
        <label className="field-label">
          Confirm new password
          <input name="confirm" type="password" required minLength={10} maxLength={200} autoComplete="new-password" className="field" />
        </label>
        <p id="password-hint" className="text-[12px] text-text-muted">At least 10 characters. Changing it signs you out everywhere else.</p>
        <div className="flex flex-col gap-2 pt-1">
          <button disabled={pending} className="btn btn-primary w-full">
            {pending ? "Updating…" : "Update password"}
          </button>
          <StatusMessage text={state.error ?? (state.done ? "Password changed." : null)} error={Boolean(state.error)} collapseWhenEmpty className="font-medium" />
        </div>
      </form>
    </section>
  );
}
