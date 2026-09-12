import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JoinChoice } from "@/components/fantasy/FantasyControls";
import { joinRoute } from "@/lib/fantasy/membership";
import { getJoinContext } from "@/lib/fantasy/service";

type Props = { params: Promise<{ leagueId: string }>; searchParams: Promise<{ code?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const user = await requireFantasyAdmin();
  const ctx = await getJoinContext((await params).leagueId, { id: user.id, email: user.email });
  return { title: ctx ? `Join ${ctx.league.name}` : "Join" };
}

/** The claim page: reached from the join tabs or an invite link (?code=…). */
export default async function JoinLeaguePage({ params, searchParams }: Props) {
  const user = await requireFantasyAdmin();
  const { leagueId } = await params;
  const code = (await searchParams).code ?? null;
  const ctx = await getJoinContext(leagueId, { id: user.id, email: user.email });
  if (!ctx) notFound();

  const route = joinRoute({
    isMember: ctx.isMember,
    openJoin: ctx.league.openJoin,
    capacity: ctx.capacity,
    invited: ctx.invited,
    codeMatches: code !== null && code === ctx.league.inviteCode,
  });

  return (
    <main>
      <Link href="/fantasy/join" className="text-sm text-muted hover:underline">
        ← Join a league
      </Link>
      <h1 className="mt-1 text-2xl font-bold">{ctx.league.name}</h1>
      <p className="mt-1 mb-6 text-sm text-muted">
        {ctx.capacity.teamCount} of {ctx.league.maxTeams} teams
        {route === "invited" && " · you're invited"}
        {route === "code" && " · joining by invite link"}
        {route === "open" && " · open to anyone"}
      </p>

      {route === "member" && (
        <p className="rounded-xl border border-edge bg-card px-4 py-6 text-sm">
          You&apos;re already in this league.{" "}
          <Link href={`/fantasy/${leagueId}`} className="text-accent hover:underline">
            Open it →
          </Link>
        </p>
      )}
      {route === null && (
        <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
          {ctx.capacity.unclaimed === 0 && ctx.capacity.teamCount >= ctx.league.maxTeams
            ? "This league is full."
            : "This league is invite only. Ask the commissioner for an invite or their invite link."}
        </p>
      )}
      {(route === "open" || route === "invited" || route === "code") && (
        <JoinChoice
          leagueId={leagueId}
          code={code}
          openFranchises={ctx.league.teams.filter((t) => t.ownerId === null).map((t) => ({ id: t.id, name: t.name }))}
          canCreate={!ctx.seasonUnderway && ctx.capacity.teamCount < ctx.league.maxTeams}
        />
      )}
    </main>
  );
}
