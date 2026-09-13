import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { requireLeagueView } from "@/lib/fantasy/gate";
import { pointsLabel, recordLabel } from "@/lib/fantasy/history";
import { positionLabel } from "@/lib/fantasy/positions";
import { computeStandings, notableMatchups, type ScoredMatchup } from "@/lib/fantasy/standings";
import { getSeason, getTeamRoster } from "@/lib/queries/fantasy";

type Props = { params: Promise<{ leagueId: string; year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId, year } = await params;
  await requireLeagueView(leagueId);
  return { title: `${year} in review` };
}

/**
 * A season, remembered: who won it and who carried them, the table it finished on, and the
 * three games people will still bring up. Everything here is already on file — this page
 * just tells it as a story instead of a grid.
 */
export default async function RecapPage({ params }: Props) {
  const { leagueId, year } = await params;
  await requireLeagueView(leagueId);
  const season = await getSeason(leagueId, Number(year));
  if (!season || season.imported) notFound();

  const teamById = new Map(season.teams.map((t) => [t.id, t]));
  const nameOf = (id: string) => teamById.get(id)?.name ?? "?";
  // MatchupView names the sides homeId/awayId; the engine wants ScoredMatchup.
  const games: ScoredMatchup[] = season.matchups.map((m) => ({ week: m.week, homeId: m.homeId, awayId: m.awayId, homeScore: m.homeScore, awayScore: m.awayScore, isPlayoff: m.isPlayoff }));
  const table = computeStandings(season.teams.map((t) => t.id), games);
  const champion = season.teams.find((t) => t.isChampion) ?? null;
  const mvp = champion ? (await getTeamRoster(champion.id))?.teamSeason.mvp ?? null : null;
  const notable = notableMatchups(games, 1);
  const scoredWeeks = new Set(season.matchups.filter((m) => m.homeScore !== null).map((m) => m.week));
  const done = season.status === "COMPLETE";

  // The best single week anyone had — the number people quote for years.
  const best = season.matchups
    .flatMap((m) =>
      m.homeScore === null || m.awayScore === null
        ? []
        : [
            { teamId: m.homeId, week: m.week, points: m.homeScore },
            { teamId: m.awayId, week: m.week, points: m.awayScore },
          ],
    )
    .sort((a, b) => b.points - a.points)[0];

  return (
    <main>
      <Link href={`/fantasy/${leagueId}/${year}`} className="text-sm text-muted hover:underline">
        ← {year} season
      </Link>
      <header className="mt-1 mb-6">
        <h1 className="text-2xl font-bold">{year} in review</h1>
        <p className="mt-1 text-sm text-muted">
          {season.league.name} · {scoredWeeks.size} {scoredWeeks.size === 1 ? "week" : "weeks"} played
          {done ? " · final" : " · still being played, so this fills in as it goes"}
        </p>
      </header>

      {champion ? (
        <section className="mb-8 rounded-xl border border-accent bg-card p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-accent">Champion</div>
          <div className="mt-2 flex items-center gap-3">
            <TeamBadge team={champion} size={44} />
            <div className="min-w-0">
              <Link href={`/fantasy/${leagueId}/${year}/teams/${champion.id}`} className="text-xl font-bold hover:underline">
                {champion.name}
              </Link>
              <div className="text-sm text-muted">
                {recordLabel(champion)} · {pointsLabel(champion.pointsFor)} points
                {champion.owner && ` · ${champion.owner.displayName}`}
              </div>
            </div>
          </div>
          {mvp && (
            <p className="mt-3 text-sm">
              <span className="font-semibold text-accent">🏅 Championship MVP</span>{" "}
              <span className="text-muted">
                {mvp.name} · {positionLabel(mvp.position)}
              </span>
            </p>
          )}
        </section>
      ) : (
        <p className="mb-8 rounded-xl border border-dashed border-edge px-4 py-6 text-center text-sm text-muted">
          No champion yet — this reads better once the season is done.
        </p>
      )}

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Games people will bring up</h2>
        <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
          <Notable label="Highest scoring" game={notable.highestScoring[0]} nameOf={nameOf} />
          <Notable label="Closest" game={notable.closest[0]} nameOf={nameOf} />
          <Notable label="Biggest blowout" game={notable.biggestBlowouts[0]} nameOf={nameOf} />
          {best && (
            <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">Best week</span>
              <span className="min-w-0 flex-1">
                {nameOf(best.teamId)} <span className="text-muted">· week {best.week}</span>
              </span>
              <span className="font-semibold tabular-nums">{best.points.toFixed(1)}</span>
            </li>
          )}
        </ul>
      </section>

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Final table</h2>
        <div className="overflow-x-auto rounded-xl border border-edge bg-card">
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2">#</th>
                <th className="px-2 py-2">Team</th>
                <th className="px-2 py-2">W-L</th>
                <th className="px-2 py-2 text-right">PF</th>
                <th className="px-3 py-2 text-right">PA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-edge">
              {table.map((row) => {
                const team = teamById.get(row.teamId);
                if (!team) return null;
                return (
                  <tr key={row.teamId}>
                    <td className="px-3 py-2 tabular-nums">{row.rank}</td>
                    <td className="px-2 py-2">
                      <span className="flex items-center gap-2">
                        <TeamBadge team={team} size={20} />
                        <Link href={`/fantasy/${leagueId}/${year}/teams/${team.id}`} className="hover:underline">
                          {team.name}
                        </Link>
                        {team.isChampion && <span title="Champion">🏆</span>}
                      </span>
                    </td>
                    <td className="px-2 py-2 tabular-nums">
                      {row.wins}-{row.losses}
                      {row.ties ? `-${row.ties}` : ""}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{row.pointsFor.toFixed(1)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{row.pointsAgainst.toFixed(1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function Notable({
  label,
  game,
  nameOf,
}: {
  label: string;
  game: { week: number; homeId: string; awayId: string; homeScore: number | null; awayScore: number | null } | undefined;
  nameOf: (id: string) => string;
}) {
  if (!game || game.homeScore === null || game.awayScore === null) return null;
  const homeWon = game.homeScore > game.awayScore;
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-3 py-2.5 text-sm">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</span>
      <span className="min-w-0 flex-1">
        <span className={homeWon ? "font-medium" : "text-muted"}>{nameOf(game.homeId)}</span>{" "}
        <span className="tabular-nums">
          {game.homeScore.toFixed(1)}–{game.awayScore.toFixed(1)}
        </span>{" "}
        <span className={homeWon ? "text-muted" : "font-medium"}>{nameOf(game.awayId)}</span>
        <span className="text-muted"> · week {game.week}</span>
      </span>
    </li>
  );
}
