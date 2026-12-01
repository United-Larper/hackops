import { unstable_rethrow } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import type { BoardDto, CategoryDto, MemberDto } from "@hackops/shared";
import { FilterSelect } from "@/components/filter-select";
import { DueSoon, EmptyState, PageHeader } from "@/components/shell/page-header";
import { api, ApiError } from "@/lib/api";
import { Board } from "./board";

export const metadata: Metadata = { title: "Board" };

// Filters live in the URL so a filtered board can be shared.
type Search = { category?: string; owner?: string; region?: string; mode?: string; week?: string; skipped?: string };
const KEYS = ["category", "owner", "region", "mode", "week", "skipped"] as const;

const qs = (s: Search, change: Partial<Search> = {}) => {
  const p = new URLSearchParams(Object.entries({ ...s, ...change }).filter(([k, v]) => v && (KEYS as readonly string[]).includes(k)) as [string, string][]);
  const out = p.toString();
  return out ? `?${out}` : "";
};

function Toggle({ s, name, children }: { s: Search; name: "week" | "skipped"; children: string }) {
  const on = s[name] === "1";
  return (
    <Link
      href={`/board${qs(s, { [name]: on ? "" : "1" })}`}
      aria-pressed={on}
      className={`inline-flex h-9 items-center rounded-full border px-3.5 text-sm font-medium transition-colors ${
        on ? "border-line-strong bg-text text-ground" : "border-line bg-panel hover:border-line-strong"
      }`}
    >
      {children}
    </Link>
  );
}

export default async function BoardPage({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams;
  let board: BoardDto | null = null;
  let categories: CategoryDto[] = [];
  let members: MemberDto[] = [];
  let error: string | null = null;
  try {
    [board, categories, members] = await Promise.all([
      api<BoardDto>(`/hackathons/board${qs(s)}`),
      api<CategoryDto[]>("/categories"),
      api<MemberDto[]>("/members"),
    ]);
  } catch (e) {
    unstable_rethrow(e); // let the sign-in redirect through
    error = e instanceof ApiError ? e.message : "Couldn't load the board.";
  }
  const filtered = Boolean(s.category || s.owner || s.region || s.mode || s.week);
  const total = board ? Object.values(board).flat().length : 0;
  const query = qs(s).slice(1);

  return (
    <>
      <PageHeader title="Board" />

      <div role="search" className="flex flex-wrap items-center gap-2" aria-label="Filter the board">
        <FilterSelect
          basePath="/board"
          query={query}
          name="category"
          value={s.category ?? ""}
          ariaLabel="Category"
          options={[{ value: "", label: "All categories" }, ...categories.map((c) => ({ value: c.slug, label: c.name }))]}
        />
        <FilterSelect
          basePath="/board"
          query={query}
          name="owner"
          value={s.owner ?? ""}
          ariaLabel="Owner"
          options={[{ value: "", label: "Any owner" }, ...members.map((m) => ({ value: m.id, label: m.name }))]}
        />
        <FilterSelect
          basePath="/board"
          query={query}
          name="region"
          value={s.region ?? ""}
          ariaLabel="Region"
          options={[
            { value: "", label: "Everywhere" },
            { value: "malaysia", label: "Malaysia" },
            { value: "overseas", label: "Overseas" },
            { value: "online", label: "Online" },
          ]}
        />
        <FilterSelect
          basePath="/board"
          query={query}
          name="mode"
          value={s.mode ?? ""}
          ariaLabel="Format"
          options={[
            { value: "", label: "Any format" },
            { value: "online", label: "Online" },
            { value: "in_person", label: "In person" },
          ]}
        />
        <Toggle s={s} name="week">Due this week</Toggle>
        <Toggle s={s} name="skipped">Show skipped</Toggle>
        {filtered && (
          <Link href={`/board${qs({ skipped: s.skipped })}`} className="inline-flex h-9 items-center px-1.5 text-sm text-muted underline hover:text-text">
            Clear filters
          </Link>
        )}
      </div>

      <DueSoon />

      {error || !board ? (
        <EmptyState title="Can't reach the API">{error}</EmptyState>
      ) : total === 0 && !filtered ? (
        <EmptyState title="Nothing on the board yet">
          Mark a hackathon <strong>Interested</strong> in <Link href="/discover" className="underline">Discover</Link> and it lands in the first column here.
        </EmptyState>
      ) : (
        <>
          {total === 0 && (
            <p className="text-sm text-muted">
              Nothing matches these filters. <Link href={`/board${qs({ skipped: s.skipped })}`} className="underline">Clear them</Link>.
            </p>
          )}
          <Board board={board} />
        </>
      )}
    </>
  );
}
