import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MatchupList } from "@/components/fantasy/MatchupList";
import { RunSeasonPanel, seasonProgress } from "@/components/fantasy/RunSeasonPanel";
import { getSeason } from "@/lib/queries/fantasy";
import { leagueViewer } from "@/lib/fantasy/viewer";

type Props = { params: Promise<{ leagueId: string; year: string }>; searchParams: Promise<{ week?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireFantasyAdmin();
  const { year } = await params;
  return { title: `Scoreboard · ${year}` };
}

/** The week's games. Week pills cover the regular season and each playoff round; the one being played is the default. */
export default async function ScoreboardPage({ params, searchParams }: Props) {
  const user = await requireFantasyAdmin();
  const { leagueId, year } = await params;
  const season = await getSeason(leagueId, Number(year));
  if (!season || season.imported) notFound();
  const { canRun } = await leagueViewer(user, { commissionerId: season.commissionerId });
  const teamById = new Map(season.teams.map((t) => [t.id, t]));
  const { playoff } = seasonProgress(season);
  const allWeeks = [...new Set(season.matchups.map((m) => m.week))].sort((a, b) => a - b);
  const requested = Number.parseInt((await searchParams).week ?? "", 10);
  const week = allWeeks.includes(requested) ? requested : (season.currentWeek ?? allWeeks.at(-1) ?? null);
  const games = week === null ? [] : season.matchups.filter((m) => m.week === week);
  const round = games.find((m) => m.isPlayoff)?.playoffRound ?? null;
  const roundLabel = (w: number) => {
    const r = playoff.find((m) => m.week === w)?.playoffRound;
    return r ? `P${r}` : `Wk ${w}`;
  };
  const editable = canRun && ((season.status === "IN_SEASON" && !games.some((m) => m.isPlayoff)) || (season.status === "PLAYOFFS" && round !== null));
  const mine = season.teams.find((t) => t.owner?.id === user.id)?.id ?? null;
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
          <nav className="mb-3 flex gap-1 overflow-x-auto pb-1 scroll-strip" aria-label="Week">
            {allWeeks.map((w) => {
              const scored = season.matchups.filter((m) => m.week === w).every((m) => m.homeScore !== null);
              return (
                <Link
                  key={w}
                  href={w === season.currentWeek ? base : `${base}?week=${w}`}
                  aria-current={w === week ? "page" : undefined}
                  className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${
                    w === week ? "bg-accent text-accent-fg" : scored ? "text-muted hover:bg-hover hover:text-fg" : "border border-edge text-muted hover:text-fg"
                  }`}
                >
                  {roundLabel(w)}
                </Link>
              );
            })}
          </nav>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
            {round ? `Playoffs · round ${round}` : `Week ${week}`}
            <span className="ml-2 font-normal normal-case tracking-normal">{games.every((m) => m.homeScore !== null) ? "final" : "not scored yet"}</span>
          </h2>
          <MatchupList matchups={games} teamById={teamById} leagueId={leagueId} year={season.year} editable={editable} highlightTeamId={mine} />
        </>
      )}
    </main>
  );
}
