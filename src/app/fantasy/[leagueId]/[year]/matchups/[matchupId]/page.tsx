import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LineupEditor } from "@/components/fantasy/LineupEditor";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { getMatchupDetail, type MatchupDetail } from "@/lib/queries/fantasy";
import { weekStatsProvenance } from "@/lib/stats/import";

type Props = { params: Promise<{ leagueId: string; year: string; matchupId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireFantasyAdmin();
  const m = await getMatchupDetail((await params).matchupId);
  return { title: m ? `${m.home.name} vs ${m.away.name} · week ${m.week}` : "Matchup" };
}

/** The box score: both lineups side by side, points per starter once the week is scored. */
export default async function MatchupPage({ params }: Props) {
  await requireFantasyAdmin();
  const { leagueId, year, matchupId } = await params;
  const m = await getMatchupDetail(matchupId);
  if (!m || m.season.leagueId !== leagueId) notFound();
  const provenance = m.scored ? await weekStatsProvenance(m.season.year, m.week) : null;
  const bye = m.home.teamSeasonId === m.away.teamSeasonId;
  const homeWon = m.scored && m.home.score! > m.away.score!;
  const awayWon = m.scored && m.away.score! > m.home.score!;

  return (
    <main>
      <Link href={`/fantasy/${leagueId}/${year}/scoreboard?week=${m.week}`} className="text-sm text-muted hover:underline">
        ← Scoreboard · week {m.week}
      </Link>
      <header className="mt-1 mb-5">
        <div className="text-xs font-semibold uppercase tracking-wide text-muted">
          {m.isPlayoff ? `Playoffs · round ${m.playoffRound}` : `Week ${m.week}`}
          {m.upvotes > 0 && ` · ▲ ${m.upvotes}`}
        </div>
        {bye ? (
          <h1 className="text-2xl font-bold">{m.home.name} — bye</h1>
        ) : (
          <h1 className="flex flex-wrap items-baseline gap-x-3 text-2xl font-bold">
            <Side side={m.home} won={homeWon} lost={awayWon} leagueId={leagueId} year={year} />
            <span className="text-base font-normal text-muted">vs</span>
            <Side side={m.away} won={awayWon} lost={homeWon} leagueId={leagueId} year={year} />
          </h1>
        )}
        <p className="mt-1 text-sm text-muted">
          {m.scored ? `Final · decided by ${Math.abs(m.home.score! - m.away.score!).toFixed(1)}` : "Not scored yet — lineups below are what each side has set so far."}
          {provenance && (
            <span className="ml-2 rounded-full border border-edge px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide">
              {provenance.source?.startsWith("sportsdataio") ? (provenance.simulated ? "feed trial · scrambled" : "real stats") : "simulated stats"}
            </span>
          )}
        </p>
      </header>

      {!bye && (
        <div className="grid gap-6 lg:grid-cols-2">
          {[m.home, m.away].map((side) => (
            <section key={side.teamSeasonId}>
              <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted">
                <TeamBadge team={side} size={22} />
                {side.name}
              </h2>
              {side.lineup ? (
                side.lineup.entries.length === 0 && m.scored ? (
                  <p className="rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">Scored before lineups existed — only the total survives.</p>
                ) : (
                  <LineupEditor lineup={side.lineup} leagueId={leagueId} year={Number(year)} canEdit={false} />
                )
              ) : (
                <p className="text-sm text-muted">No lineup.</p>
              )}
            </section>
          ))}
        </div>
      )}
    </main>
  );
}

function Side({ side, won, lost, leagueId, year }: { side: MatchupDetail["home"]; won: boolean; lost: boolean; leagueId: string; year: string }) {
  return (
    <span className={lost ? "text-muted" : ""}>
      <Link href={`/fantasy/${leagueId}/${year}/teams/${side.teamSeasonId}`} className="hover:underline">
        {side.name}
      </Link>
      {side.score !== null && <span className="ml-2 tabular-nums">{side.score.toFixed(1)}</span>}
      {won && <span className="ml-1 text-sm font-semibold text-accent">W</span>}
    </span>
  );
}
