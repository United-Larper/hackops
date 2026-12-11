import { unstable_rethrow } from "next/navigation";
import type { Metadata } from "next";
import Link from "next/link";
import type { BoardDto, CategoryDto, MemberDto } from "@hackops/shared";
import { FilterSelect } from "@/components/filter-select";
import { Icon } from "@/components/icon";
import { DueSoon, EmptyState, PageHeader } from "@/components/shell/page-header";
import { api, ApiError } from "@/lib/api";
import { Board } from "./board";

export const metadata: Metadata = { title: "Board" };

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
      className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors ${
        on
          ? "border-text-primary bg-text-primary text-text-inverse"
          : "border-border-default bg-bg-surface text-text-primary hover:border-border-strong"
      }`}
    >
      {children}
      {on && <Icon name="x" size={12} />}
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
    unstable_rethrow(e);
    error = e instanceof ApiError ? e.message : "Couldn't load the board.";
  }
  const filtered = Boolean(s.category || s.owner || s.region || s.mode || s.week);
  const total = board ? Object.values(board).flat().length : 0;
  const query = qs(s).slice(1);

  return (
    <>
      <PageHeader
        title="Pipeline"
        subtitle={
          board
            ? `${total} hackathon${total === 1 ? "" : "s"} in flight · drag cards between stages`
            : "Track hackathons from interest through results"
        }
        action={
          <Link href="/discover" className="btn btn-secondary">
            <Icon name="plus" size={16} />
            Add from Discover
          </Link>
        }
      />

      <DueSoon />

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
        <Toggle s={s} name="week">Due ≤ 7 days</Toggle>
        <Toggle s={s} name="skipped">Show skipped</Toggle>
        {filtered && (
          <Link href={`/board${qs({ skipped: s.skipped })}`} className="inline-flex h-9 items-center px-2 text-[13px] font-medium text-brand-primary hover:underline">
            Clear filters
          </Link>
        )}
      </div>

      {error || !board ? (
        <EmptyState title="Can't reach the API">{error}</EmptyState>
      ) : total === 0 && !filtered ? (
        <EmptyState title="Nothing on the board yet">
          Mark a hackathon <strong>Interested</strong> in <Link href="/discover" className="font-medium text-brand-primary underline">Discover</Link> and it lands in the first column here.
        </EmptyState>
      ) : (
        <>
          {total === 0 && (
            <p className="text-[14px] text-text-secondary">
              Nothing matches these filters. <Link href={`/board${qs({ skipped: s.skipped })}`} className="font-medium text-brand-primary underline">Clear them</Link>.
            </p>
          )}
          <Board board={board} />
        </>
      )}
    </>
  );
}
