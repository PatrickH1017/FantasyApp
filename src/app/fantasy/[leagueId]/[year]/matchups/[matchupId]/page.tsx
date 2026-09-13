import { requireLeagueView } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LineupEditor } from "@/components/fantasy/LineupEditor";
import { MatchupScoreBox } from "@/components/fantasy/MatchupScoreBox";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { getMatchupDetail, reigningChampionTeamId } from "@/lib/queries/fantasy";
import { weekStatsProvenance } from "@/lib/stats/import";

type Props = {
  params: Promise<{ leagueId: string; year: string; matchupId: string }>;
  /** `from` is the team page that linked here — so "back" returns there, not to the scoreboard. */
  searchParams: Promise<{ from?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId, matchupId } = await params;
  await requireLeagueView(leagueId);
  const m = await getMatchupDetail(matchupId);
  return { title: m ? `${m.home.name} vs ${m.away.name} · week ${m.week}` : "Matchup" };
}

/** The box score: both lineups side by side, points per starter once the week is scored. */
export default async function MatchupPage({ params, searchParams }: Props) {
  const { leagueId, year, matchupId } = await params;
  await requireLeagueView(leagueId);
  const m = await getMatchupDetail(matchupId);
  if (!m || m.season.leagueId !== leagueId) notFound();
  // Only a team that actually played this game may be the way back — no open redirect.
  const from = (await searchParams).from;
  const backToTeam = from === m.home.teamSeasonId || from === m.away.teamSeasonId ? from : null;
  const backName = backToTeam === m.home.teamSeasonId ? m.home.name : m.away.name;
  const [provenance, championTeamId] = await Promise.all([
    m.scored ? weekStatsProvenance(m.season.year, m.week) : null,
    reigningChampionTeamId(leagueId, m.season.year),
  ]);
  const bye = m.home.teamSeasonId === m.away.teamSeasonId;
  const weekLabel = m.isPlayoff ? `Playoffs · round ${m.playoffRound}` : `Week ${m.week}`;

  return (
    <main>
      <Link
        href={backToTeam ? `/fantasy/${leagueId}/${year}/teams/${backToTeam}` : `/fantasy/${leagueId}/${year}/scoreboard?week=${m.week}`}
        className="text-sm text-muted hover:underline"
      >
        ← {backToTeam ? backName : `Scoreboard · week ${m.week}`}
      </Link>
      {bye ? (
        <header className="mt-1 mb-5">
          <div className="text-xs font-semibold uppercase tracking-wide text-muted">{weekLabel}</div>
          <h1 className="text-2xl font-bold">{m.home.name} — bye</h1>
        </header>
      ) : (
        <MatchupScoreBox home={m.home} away={m.away} leagueId={leagueId} year={year} weekLabel={weekLabel} scored={m.scored} championTeamId={championTeamId} />
      )}
      <p className="mb-5 -mt-3 text-sm text-muted">
        {m.scored ? null : "Not scored yet — the lineups below are what each side has set so far."}
        {m.upvotes > 0 && <span className="mr-2">▲ {m.upvotes}</span>}
        {provenance && (
          <span className="rounded-full border border-edge px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide">
            {provenance.source?.startsWith("sportsdataio") ? (provenance.simulated ? "feed trial · scrambled" : "real stats") : "simulated stats"}
          </span>
        )}
      </p>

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

