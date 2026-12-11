"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import type { MemberRefDto } from "@hackops/shared";
import { logout } from "@/lib/actions";
import { initials } from "@/lib/format";
import { Icon } from "../icon";
import { NAV } from "./nav";

export type LiveStrip = { id: string; title: string; dueAt: string };
export type NavCounts = { discover?: number; board?: number };

export function Wordmark({ size = 20, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        className={`inline-flex items-center justify-center rounded-[6px] p-1.5 ${
          dark ? "bg-bg-inverse text-text-inverse" : "bg-brand-volt text-text-primary"
        }`}
      >
        <Icon name="bolt" size={size} />
      </span>
      <span className={`font-sans text-[17px] leading-6 font-semibold tracking-[-0.2px] ${dark ? "text-text-primary" : "text-text-inverse"}`}>
        HackOps
      </span>
    </span>
  );
}

function useActive() {
  const path = usePathname();
  return (href: string) => path === href || path.startsWith(`${href}/`);
}

function formatClock(dueAt: string, now: number) {
  const s = Math.max(0, Math.floor((new Date(dueAt).getTime() - now) / 1000));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
}

/** Desktop navigation: dark slate sidebar with volt active indicator, optional live build card, and member footer. */
export function Rail({
  me,
  teamName,
  counts,
  live,
}: {
  me: MemberRefDto | null;
  teamName?: string | null;
  counts?: NavCounts;
  live?: LiveStrip | null;
}) {
  const active = useActive();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [live]);

  return (
    <nav
      aria-label="Main"
      className="rail sticky top-0 hidden h-dvh w-[248px] flex-col gap-1 bg-bg-inverse p-4 text-text-inverse-muted md:flex"
    >
      <Link href="/board" className="mb-3 px-2 pt-1 pb-2" aria-label="HackOps home">
        <Wordmark size={20} />
      </Link>

      <p className="px-2 pb-1 text-[11px] leading-[14px] font-semibold tracking-[0.66px] text-text-inverse-muted uppercase">
        {teamName ? `${teamName} · Team` : "Team workspace"}
      </p>

      <div className="flex flex-col gap-1">
        {NAV.map((item) => {
          const on = active(item.href);
          const count = item.href === "/discover" ? counts?.discover : item.href === "/board" ? counts?.board : undefined;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={on ? "page" : undefined}
              className={`flex items-center gap-2.5 rounded-[10px] px-3 py-[9px] text-[13px] leading-4 font-medium transition-colors ${
                on ? "bg-bg-inverse-2 text-text-inverse" : "text-text-inverse-muted hover:bg-bg-inverse-2/70 hover:text-text-inverse"
              }`}
            >
              {on && <span className="h-4 w-[3px] shrink-0 rounded-full bg-brand-volt" aria-hidden />}
              <Icon name={item.icon} size={18} />
              <span className="flex-1 truncate">{item.label}</span>
              {typeof count === "number" && count > 0 && (
                <span
                  className={`rounded-full px-1.5 py-px font-mono text-[11px] leading-[14px] font-medium ${
                    on ? "bg-brand-volt text-text-primary" : "bg-border-inverse text-text-inverse-muted"
                  }`}
                >
                  {count}
                </span>
              )}
              {item.external && <Icon name="external" size={13} className="text-text-inverse-muted" />}
            </Link>
          );
        })}
      </div>

      <div className="mt-auto flex flex-col gap-3 pt-4">
        {live && (
          <Link
            href={`/h/${live.id}`}
            className="flex flex-col gap-1.5 rounded-[14px] border border-border-inverse bg-bg-inverse-2 p-3.5 transition-colors hover:border-text-inverse-muted"
          >
            <span className="flex items-center gap-1.5 text-[11px] leading-[14px] font-semibold tracking-[0.66px] text-brand-volt uppercase">
              <span className="size-2 rounded-full bg-brand-volt" aria-hidden />
              Live now
            </span>
            <span className="truncate text-[14px] leading-5 font-medium text-text-inverse">{live.title}</span>
            <span suppressHydrationWarning className="font-mono text-[11px] leading-[14px] font-medium text-text-inverse-muted">
              {formatClock(live.dueAt, now)} to submission
            </span>
          </Link>
        )}

        {me && (
          <div className="flex items-center gap-2.5 rounded-[10px] p-2">
            <Link href={`/team/${me.id}`} className="flex min-w-0 flex-1 items-center gap-2.5 group" title="Your profile and security">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand-primary">
                {initials(me.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] leading-4 font-medium text-text-inverse group-hover:underline">
                  {me.name}
                </span>
                <span className="block text-[12px] leading-4 text-text-inverse-muted">Profile &amp; 2FA</span>
              </span>
            </Link>
            <form action={logout}>
              <button
                type="submit"
                aria-label="Sign out"
                title="Sign out"
                className="grid size-8 place-items-center rounded-[6px] text-text-inverse-muted transition-colors hover:bg-bg-inverse-2 hover:text-text-inverse"
              >
                <Icon name="logout" size={16} />
              </button>
            </form>
          </div>
        )}
      </div>
    </nav>
  );
}

/** Phone navigation: dark top bar, optional live build strip, and five-item bottom tab bar. */
export function MobileBars({ live }: { live?: LiveStrip | null }) {
  const active = useActive();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [live]);

  return (
    <>
      <header className="rail sticky top-0 z-20 flex items-center justify-between bg-bg-inverse px-4 py-3 md:hidden">
        <Link href="/board" aria-label="HackOps home">
          <Wordmark size={16} />
        </Link>
        <Link href="/portfolio" className="inline-flex items-center gap-1 text-xs font-medium text-text-inverse-muted hover:text-text-inverse">
          Portfolio <Icon name="external" size={12} />
        </Link>
      </header>

      <div className="fixed inset-x-0 bottom-0 z-20 md:hidden">
        {live && (
          <Link
            href={`/h/${live.id}`}
            className="flex items-center gap-2 border-t border-border-inverse bg-bg-inverse-2 px-4 py-2 text-[13px]"
          >
            <span className="size-2 shrink-0 rounded-full bg-brand-volt" aria-hidden />
            <span className="min-w-0 flex-1 truncate font-medium text-text-inverse">{live.title}</span>
            <span suppressHydrationWarning className="font-mono text-[13px] font-medium text-brand-volt">
              {formatClock(live.dueAt, now)}
            </span>
            <Icon name="chevron-right" size={16} className="text-text-inverse-muted" />
          </Link>
        )}
        <nav
          aria-label="Main"
          className="rail grid grid-cols-5 border-t border-border-inverse bg-bg-inverse px-2 pt-1.5 pb-[max(12px,env(safe-area-inset-bottom))]"
        >
          {NAV.filter((n) => n.mobile).map((item) => {
            const on = active(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={`flex min-h-12 flex-col items-center justify-center gap-1 py-1 text-[11px] font-medium ${
                  on ? "text-text-inverse" : "text-text-inverse-muted"
                }`}
              >
                <Icon name={item.icon} size={20} className={on ? "text-brand-volt" : ""} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </>
  );
}
