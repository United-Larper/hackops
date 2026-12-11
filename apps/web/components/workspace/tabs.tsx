"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Workspace tabs: each tab is its own route, so a link opens the right one. */
export function Tabs({
  base,
  tabs,
  tone = "light",
}: {
  base: string;
  tabs: { href: string; label: string; dot?: boolean }[];
  tone?: "light" | "dark";
}) {
  const path = usePathname();
  const dark = tone === "dark";
  return (
    <nav
      aria-label="Workspace"
      className={`overflow-x-auto overflow-y-hidden border-b ${dark ? "border-border-inverse" : "border-border-default"}`}
    >
      <ul className="flex gap-1">
        {tabs.map((t) => {
          const href = `${base}${t.href}`;
          const on = t.href ? path.startsWith(href) : path === base;
          return (
            <li key={t.href}>
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                className={`-mb-px flex min-h-10 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[13px] leading-4 font-medium whitespace-nowrap transition-colors ${
                  dark
                    ? on
                      ? "border-brand-volt text-text-inverse"
                      : "border-transparent text-text-inverse-muted hover:text-text-inverse"
                    : on
                      ? "border-brand-primary text-text-primary"
                      : "border-transparent text-text-secondary hover:text-text-primary"
                }`}
              >
                {t.label}
                {t.dot && <span className="size-1.5 rounded-full bg-urgency-critical" aria-hidden />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
