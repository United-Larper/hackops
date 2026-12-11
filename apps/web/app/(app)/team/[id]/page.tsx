import type { Metadata } from "next";
import Link from "next/link";
import { notFound, unstable_rethrow } from "next/navigation";
import { cache } from "react";
import type { MeDto, MemberDetailDto } from "@hackops/shared";
import { Icon } from "@/components/icon";
import { PageHeader } from "@/components/shell/page-header";
import { api, ApiError } from "@/lib/api";
import { ROLE_LABEL } from "@/lib/format";
import { ResultSquare } from "@/components/result";
import { MYT } from "@/lib/time";
import { MemberForm } from "../member-form";
import { PasswordForm } from "./password-form";
// import { TwoStepForm } from "./two-step-form";

type Props = { params: Promise<{ id: string }> };

const getMember = cache(async (id: string) => {
  try {
    return await api<MemberDetailDto>(`/members/${encodeURIComponent(id)}`);
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof ApiError && e.status === 404) notFound();
    throw e;
  }
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getMember((await params).id)).name };
}

export default async function MemberPage({ params }: Props) {
  const [m, me] = await Promise.all([getMember((await params).id), api<MeDto>("/auth/me")]);
  return (
    <>
      <div className="flex items-center gap-1.5 text-[12px] text-text-muted">
        <Link href="/team" className="hover:text-text-primary hover:underline">Team</Link>
        <span>›</span>
        <span className="text-text-primary">{m.name}</span>
      </div>
      <PageHeader
        title={m.name}
        subtitle={m.preferredRoles.map((r) => ROLE_LABEL[r]).join(" · ") || "Team member"}
        action={
          <Link href={`/portfolio?member=${encodeURIComponent(m.id)}`} className="btn btn-secondary btn-sm">
            <Icon name="external" size={14} />
            Public CV link
          </Link>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,48rem)_minmax(280px,380px)] lg:items-start">
        <div className="flex flex-col gap-5">
          <MemberForm key={m.id} member={m} />
          <section aria-labelledby="cv-h" className="surface-card p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 id="cv-h" className="font-display text-[17px] font-semibold text-text-primary">Personal CV link</h2>
              <Link href={`/portfolio?member=${encodeURIComponent(m.id)}`} className="text-[13px] font-medium text-brand-primary hover:underline">
                Open preview
              </Link>
            </div>
            <code className="mt-3 block overflow-x-auto rounded-[10px] bg-bg-sunken px-3.5 py-2.5 font-mono text-[12px] text-text-primary">
              {`/portfolio?member=${m.id}`}
            </code>
            <p className="mt-2 text-[12px] text-text-muted">
              Shows your hackathons, results, and projects. No email, sign-up fields, notes, or retros.
            </p>
          </section>
        </div>

        <div className="flex flex-col gap-5">
          <History m={m} />
          {me.id === m.id && <PasswordForm />}
          {/* {me.id === m.id && <TwoStepForm key={String(me.twoStep)} on={me.twoStep} />} */}
        </div>
      </div>
    </>
  );
}

const monthYear = new Intl.DateTimeFormat("en-MY", { month: "short", year: "numeric", timeZone: MYT });

function History({ m }: { m: MemberDetailDto }) {
  return (
    <section aria-labelledby="history-h" className="surface-card p-5">
      <h2 id="history-h" className="font-display text-[17px] font-semibold text-text-primary">History</h2>
      {m.history.length === 0 ? (
        <p className="mt-2 text-[14px] text-text-muted">
          No past hackathons yet. Once a hackathon {m.name} is on is submitted, it shows here with their role and the result.
        </p>
      ) : (
        <ol className="mt-3 divide-y divide-border-default">
          {m.history.map(({ hackathon: h, role, accountable, result }) => (
            <li key={h.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
              <ResultSquare result={result} />
              <span className="min-w-0">
                <Link href={`/h/${h.id}`} className="block truncate text-[14px] font-semibold text-text-primary hover:underline">{h.title}</Link>
                <span className="block text-[12px] text-text-muted">
                  {ROLE_LABEL[role]}
                  {accountable && " · accountable"}
                  {h.endsAt && ` · ${monthYear.format(new Date(h.endsAt))}`}
                  {!result && " · awaiting result"}
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
