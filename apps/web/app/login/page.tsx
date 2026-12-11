import type { Metadata } from "next";
import { Icon } from "@/components/icon";
import { Wordmark } from "@/components/shell/rail";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

/** Outside the app shell: inverse brand panel on the left, canvas form area on the right. */
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  return (
    <div className="min-h-dvh bg-bg-canvas md:grid md:grid-cols-[minmax(360px,580px)_minmax(0,1fr)]">
      <header className="rail flex items-center justify-between bg-bg-inverse px-5 py-4 md:flex-col md:items-start md:justify-between md:p-14">
        <Wordmark size={20} />

        <div className="hidden flex-col gap-4 md:flex">
          <h2 className="font-display text-[48px] leading-[1.06] font-bold tracking-[-1.8px] text-text-inverse lg:text-[56px] lg:leading-[60px] lg:tracking-[-2px]">
            Find it.
            <br />
            Build it.
            <br />
            Ship before the bell.
          </h2>
          <p className="max-w-[42ch] text-[16px] leading-6 text-text-inverse-muted">
            One workspace for discovering hackathons, deciding fast, and shipping under pressure.
          </p>
        </div>

        <p className="hidden items-center gap-2 font-mono text-[11px] leading-[14px] font-medium text-text-inverse-muted md:flex">
          <Icon name="clock" size={14} />
          All dates &amp; times shown in Malaysia Time (UTC+8)
        </p>
      </header>

      <main className="flex items-start justify-center px-5 pt-10 pb-16 sm:px-8 md:items-center md:p-14">
        <div className="flex w-full max-w-[400px] flex-col gap-5">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-[36px] leading-[40px] font-bold tracking-[-1.2px] text-text-primary sm:text-[40px] sm:leading-[44px] sm:tracking-[-1.5px]">
              Sign in
            </h1>
            <p className="text-[14px] leading-5 text-text-secondary">
              Team members only. Accounts are created by your admin — there is no public sign-up.
            </p>
          </div>

          <LoginForm next={typeof next === "string" ? next : ""} />

          <p className="flex items-start gap-2 text-[12px] leading-4 text-text-muted">
            <Icon name="help" size={14} className="mt-0.5 shrink-0" />
            <span>
              No password yet, or locked out? A teammate runs{" "}
              <code className="font-mono font-medium text-text-primary">pnpm --filter api set-password your@email</code> on the server.
            </span>
          </p>
        </div>
      </main>
    </div>
  );
}
