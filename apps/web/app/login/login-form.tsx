"use client";

import { useActionState, useState } from "react";
import { StatusMessage } from "@/components/status-message";
import { login } from "@/lib/actions";

/**
 * Email and password are held here, not reset by the action: when the API asks for an authenticator code, the code
 * field appears under them and the same form is sent again with it.
 */
export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(login, {});
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <label className="field-label">
        Email
        <input
          name="email"
          type="email"
          required
          autoComplete="username"
          autoFocus
          maxLength={200}
          placeholder="you@team.my"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="field min-h-11"
        />
      </label>
      <label className="field-label">
        Password
        <input
          name="password"
          type="password"
          required
          autoComplete="current-password"
          maxLength={200}
          placeholder="••••••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="field min-h-11"
        />
      </label>
      {state.needCode && (
        <label className="field-label">
          Code from your authenticator app
          <input
            name="code"
            required
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            placeholder="000 000"
            className="field min-h-11 font-mono tracking-[0.2em] tabular-nums"
          />
        </label>
      )}
      <button disabled={pending} className="btn btn-primary min-h-11 w-full text-[14px]">
        {pending ? "Signing in…" : "Sign in"}
      </button>
      <StatusMessage text={state.error} error={Boolean(state.error)} collapseWhenEmpty className="font-medium" />
    </form>
  );
}
