"use client";

import { useRouter } from "next/navigation";

/** Auto-navigating select filter: updates one URL search param while keeping the rest. */
export function FilterSelect({
  basePath,
  query,
  name,
  value,
  ariaLabel,
  options,
  resetKeys = [],
}: {
  basePath: string;
  query: string;
  name: string;
  value: string;
  ariaLabel: string;
  options: { value: string; label: string }[];
  resetKeys?: string[];
}) {
  const router = useRouter();
  return (
    <select
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => {
        const p = new URLSearchParams(query);
        for (const k of resetKeys) p.delete(k);
        if (e.target.value) p.set(name, e.target.value);
        else p.delete(name);
        const out = p.toString();
        router.replace(out ? `${basePath}?${out}` : basePath);
      }}
      className="h-9 rounded-[10px] border border-border-default bg-bg-surface px-3 text-[13px] font-medium text-text-primary transition-colors hover:border-border-strong"
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
