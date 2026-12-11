import { unstable_rethrow } from "next/navigation";
import type { BoardDto, HackathonDto, MeDto, TeamDto } from "@hackops/shared";
import { MobileBars, Rail } from "@/components/shell/rail";
import { api } from "@/lib/api";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  // Fetch signed-in member, team name, and live building state for the shell.
  // Dead sessions redirect via unstable_rethrow; API errors degrade cleanly.
  const [me, team, discovered, board] = await Promise.all([
    api<MeDto>("/auth/me").catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
    api<TeamDto | null>("/team").catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
    api<HackathonDto[]>("/hackathons?stage=discovered&open=1").catch((e: unknown) => {
      unstable_rethrow(e);
      return [];
    }),
    api<BoardDto>("/hackathons/board").catch((e: unknown) => {
      unstable_rethrow(e);
      return null;
    }),
  ]);

  const activeBoardCount = board
    ? board.interested.length + board.registered.length + board.building.length + board.submitted.length + board.results.length
    : undefined;
  const liveEvent = board?.building.find((h) => h.submissionDueAt);
  const live = liveEvent?.submissionDueAt ? { id: liveEvent.id, title: liveEvent.title, dueAt: liveEvent.submissionDueAt } : null;

  return (
    <div className="min-h-dvh bg-bg-canvas md:grid md:grid-cols-[248px_minmax(0,1fr)]">
      {/* Only pass non-secret user fields into the client sidebar (MeDto carries fillToken). */}
      <Rail
        me={me && { id: me.id, name: me.name }}
        teamName={team?.name}
        counts={{ discover: discovered.length || undefined, board: activeBoardCount || undefined }}
        live={live}
      />
      <MobileBars live={live} />
      <main className="flex min-w-0 flex-col gap-6 px-4 pt-5 pb-32 sm:px-8 lg:px-10 lg:py-8 md:pb-10">{children}</main>
    </div>
  );
}
