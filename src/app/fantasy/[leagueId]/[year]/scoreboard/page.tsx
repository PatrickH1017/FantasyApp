import { requireLeagueView } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MatchupList } from "@/components/fantasy/MatchupList";
import { RunSeasonPanel } from "@/components/fantasy/RunSeasonPanel";
import { WeekSwitcher } from "@/components/fantasy/WeekSwitcher";
import { getSeason, reigningChampionTeamId } from "@/lib/queries/fantasy";
import { leagueViewer } from "@/lib/fantasy/viewer";

type Props = { params: Promise<{ leagueId: string; year: string }>; searchParams: Promise<{ week?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId, year } = await params;
  await requireLeagueView(leagueId);
  return { title: `Scoreboard · ${year}` };
}

/** The week's games. Week pills cover the regular season and each playoff round; the one being played is the default. */
export default async function ScoreboardPage({ params, searchParams }: Props) {
  const { leagueId, year } = await params;
  const { user } = await requireLeagueView(leagueId);
  const season = await getSeason(leagueId, Number(year));
  if (!season || season.imported) notFound();
  const { canRun } = await leagueViewer(user, { commissionerId: season.commissionerId });
  const championTeamId = await reigningChampionTeamId(leagueId, season.year);
  const teamById = new Map(season.teams.map((t) => [t.id, t]));
  const allWeeks = [...new Set(season.matchups.map((m) => m.week))].sort((a, b) => a - b);
  const requested = Number.parseInt((await searchParams).week ?? "", 10);
  const week = allWeeks.includes(requested) ? requested : (season.currentWeek ?? allWeeks.at(-1) ?? null);
  const games = week === null ? [] : season.matchups.filter((m) => m.week === week);
  const round = games.find((m) => m.isPlayoff)?.playoffRound ?? null;
  const editable = canRun && ((season.status === "IN_SEASON" && !games.some((m) => m.isPlayoff)) || (season.status === "PLAYOFFS" && round !== null));
  const mine = user === null ? null : (season.teams.find((t) => t.owner?.id === user.id)?.id ?? null);
  const base = `/fantasy/${leagueId}/${year}/scoreboard`;

  return (
    <main>
      <header className="mb-4">
        <h1 className="text-2xl font-bold">Scoreboard</h1>
        <p className="mt-1 text-sm text-muted">
          {season.league.name} · {season.year}
          {season.currentWeek && ` · week ${season.currentWeek} is being played`}
        </p>
      </header>

      {canRun && (season.status === "IN_SEASON" || season.status === "PLAYOFFS") && <RunSeasonPanel season={season} leagueId={leagueId} />}

      {allWeeks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-edge px-4 py-8 text-center text-sm text-muted">
          No games yet — the schedule is generated when the draft finishes.{" "}
          <Link href={`/fantasy/${leagueId}/${year}`} className="text-accent hover:underline">
            Standings →
          </Link>
        </p>
      ) : (
        <>
          <WeekSwitcher
            weeks={allWeeks}
            week={week ?? allWeeks[0]}
            regularSeasonWeeks={season.league.regularSeasonWeeks}
            hrefFor={(w) => (w === season.currentWeek ? base : `${base}?week=${w}`)}
            note={games.every((m) => m.homeScore !== null) ? "final" : "not scored yet"}
          />
          <MatchupList matchups={games} teamById={teamById} leagueId={leagueId} year={season.year} editable={editable} highlightTeamId={mine} championTeamId={championTeamId} />
        </>
      )}
    </main>
  );
}
