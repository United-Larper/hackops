import type { Metadata } from "next";
import { unstable_rethrow } from "next/navigation";
import type { AgentClientDto, MeDto } from "@hackops/shared";
import { Wordmark } from "@/components/shell/rail";
import { api, ApiError } from "@/lib/api";
import { ConnectForm } from "./connect-form";

export const metadata: Metadata = { title: "Connect an agent", robots: { index: false } };

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

/** Where the browser goes back to, said plainly: the agent on this computer, or a site. */
function destination(uri: string) {
  try {
    const u = new URL(uri);
    return ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) ? `the agent on this computer (port ${u.port || 80})` : u.host;
  } catch {
    return null;
  }
}

/**
 * Approve a coding agent (phase 16). An agent starting to connect is sent here by the API's /authorize; the API checks
 * the request again when the member answers, so nothing on this page is trusted. Outside the app shell, like sign-in.
 */
export default async function ConnectPage({ searchParams }: { searchParams: Promise<Search> }) {
  const q = await searchParams;
  const request = { clientId: one(q.client_id), redirectUri: one(q.redirect_uri), codeChallenge: one(q.code_challenge), state: one(q.state) || undefined };
  const back = destination(request.redirectUri);

  let client: AgentClientDto | null = null;
  let me: MeDto | null = null;
  let problem: string | null = null;
  if (!request.clientId || !request.codeChallenge || !back) {
    problem = "This link is missing what an agent sends. Start connecting again from your coding agent.";
  } else {
    try {
      [client, me] = await Promise.all([api<AgentClientDto>(`/oauth/client/${encodeURIComponent(request.clientId)}`), api<MeDto>("/auth/me")]);
    } catch (e) {
      unstable_rethrow(e); // let the sign-in redirect through
      problem = e instanceof ApiError ? e.message : "Couldn't reach HackOps. Try again in a moment.";
    }
  }

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[minmax(280px,420px)_minmax(0,1fr)]">
      <header className="rail flex items-center bg-rail px-4 py-3 md:flex-col md:items-start md:justify-between md:px-8 md:py-8">
        <Wordmark size={28} />
        <p className="hidden max-w-[30ch] text-[15px] leading-relaxed text-rail-text md:block">
          Work on your hackathons from your coding agent. It signs in as you, and what it does is logged under your name.
        </p>
      </header>
      <main className="flex items-start justify-center px-4 pt-12 pb-16 sm:px-7 md:items-center md:pt-0">
        <div className="flex w-full max-w-[440px] flex-col gap-6">
          {problem || !client || !me ? (
            <>
              <h1 className="font-display text-[34px] leading-none font-bold tracking-[-0.01em] sm:text-[40px]">Can&apos;t connect</h1>
              <p className="text-[15px] leading-relaxed text-muted">{problem}</p>
            </>
          ) : (
            <>
              <h1 className="font-display text-[34px] leading-[1.05] font-bold tracking-[-0.01em] [overflow-wrap:anywhere] sm:text-[40px]">
                Connect {client.name}?
              </h1>
              <div className="flex flex-col gap-3 text-[15px] leading-relaxed">
                <p>
                  It will work in HackOps as <span className="font-semibold">{me.name}</span>. It can:
                </p>
                <ul className="flex list-disc flex-col gap-1 pl-5 marker:text-muted">
                  <li>read your hackathons, their tasks and handoff notes</li>
                  <li>claim, add and update tasks, and post notes</li>
                  <li>set a hackathon&apos;s team and move it to another stage</li>
                </ul>
                <p className="text-muted">
                  Everything it does shows in the activity log under your name. Disconnect it any time in Settings.
                </p>
              </div>
              <ConnectForm request={request} back={back ?? ""} />
            </>
          )}
        </div>
      </main>
    </div>
  );
}
