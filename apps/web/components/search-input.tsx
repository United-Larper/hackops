"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "./icon";

/**
 * Debounced URL-backed search input: commits `?q=...` while typing, immediately on Enter,
 * and clears on `x` or Escape while preserving sibling filter params.
 */
export function SearchInput({
  basePath,
  query,
  value,
  placeholder,
  ariaLabel,
  resetKeys = [],
  className = "",
}: {
  basePath: string;
  query: string;
  value: string;
  placeholder: string;
  ariaLabel: string;
  resetKeys?: string[];
  className?: string;
}) {
  const router = useRouter();
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setText(value);
  }, [value]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function commit(next: string) {
    if (timer.current) clearTimeout(timer.current);
    const trimmed = next.trim();
    if (trimmed === value) return;
    const p = new URLSearchParams(query);
    for (const k of resetKeys) p.delete(k);
    if (trimmed) p.set("q", trimmed);
    else p.delete("q");
    const out = p.toString();
    router.replace(out ? `${basePath}?${out}` : basePath);
  }

  function clear() {
    setText("");
    commit("");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        commit(text);
      }}
      className={`relative flex items-center ${className}`}
    >
      <Icon name="magnifying-glass" size={15} className="pointer-events-none absolute left-3 text-text-muted" />
      <input
        type="search"
        value={text}
        maxLength={200}
        aria-label={ariaLabel}
        placeholder={placeholder}
        onChange={(e) => {
          const next = e.target.value;
          setText(next);
          if (timer.current) clearTimeout(timer.current);
          timer.current = setTimeout(() => commit(next), 250);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && text) {
            e.preventDefault();
            clear();
          }
        }}
        className="h-9 w-full rounded-[10px] border border-border-default bg-bg-surface pr-8 pl-9 text-[13px] text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:shadow-[0_0_0_3px_rgba(45,59,240,0.22)] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button
          type="button"
          onClick={clear}
          aria-label="Clear search"
          className="absolute right-1 grid size-7 place-items-center rounded-[6px] text-text-muted transition-colors hover:bg-bg-sunken hover:text-text-primary"
        >
          <Icon name="x" size={14} />
        </button>
      )}
    </form>
  );
}
