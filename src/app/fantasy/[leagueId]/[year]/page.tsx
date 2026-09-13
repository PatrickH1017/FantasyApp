import { requireLeagueView } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ImportedSeasonTable } from "@/components/fantasy/ImportedSeasonTable";
import { TeamLink } from "@/components/fantasy/MatchupList";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { RunSeasonPanel, seasonProgress } from "@/components/fantasy/RunSeasonPanel";
import { pointsLabel, recordLabel } from "@/lib/fantasy/history";
import { computeStandings, gameLines } from "@/lib/fantasy/standings";
import { leagueViewer } from "@/lib/fantasy/viewer";
import { getSeason, type SeasonView, reigningChampionTeamId } from "@/lib/queries/fantasy";

type Props = { params: Promise<{ leagueId: string; year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId, year } = await params;
  await requireLeagueView(leagueId);
  const season = await getSeason(leagueId, Number(year));
  return { title: season ? `${season.league.name} ${season.year}` : "Season" };
}

const STEPS = ["SETUP", "DRAFTING", "IN_SEASON", "PLAYOFFS", "COMPLETE"] as const;
const STEP_LABEL: Record<(typeof STEPS)[number], string> = {
  SETUP: "Setup",
  DRAFTING: "Draft",
  IN_SEASON: "Regular season",
  PLAYOFFS: "Playoffs",
  COMPLETE: "Complete",
};

/** Standings: where the season stands and, for the commissioner, what to run next. Games live on the Scoreboard tab. */
export default async function SeasonPage({ params }: Props) {
  const { leagueId, year } = await params;
  const { user } = await requireLeagueView(leagueId);
  const season = await getSeason(leagueId, Number(year));
  if (!season) notFound();
  const { canRun } = await leagueViewer(user, { commissionerId: season.commissionerId });
  if (season.imported) return <ImportedSeasonPage season={season} leagueId={leagueId} canRun={canRun} />;

  const championTeamId = await reigningChampionTeamId(leagueId, season.year);
  const teamById = new Map(season.teams.map((t) => [t.id, t]));
  const nameOf = (id: string) => teamById.get(id)?.name ?? "?";
  const { playoffSize } = seasonProgress(season);
  const standings = computeStandings(
    season.teams.map((t) => t.id),
    season.matchups.map((m) => ({ week: m.week, homeId: m.homeId, awayId: m.awayId, homeScore: m.homeScore, awayScore: m.awayScore, isPlayoff: m.isPlayoff })),
  );
  const champion = season.teams.find((t) => t.isChampion);
  const stepIndex = STEPS.indexOf(season.status as (typeof STEPS)[number]);
  const hasGames = season.matchups.length > 0;

  return (
    <main>
      <header className="mb-5">
        <h1 className="text-2xl font-bold">
          {season.league.name} · {season.year}
        </h1>
        <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {STEPS.map((step, i) => (
            <li key={step} className={i < stepIndex ? "text-accent" : i === stepIndex ? "font-semibold text-fg" : "text-muted"}>
              {i < stepIndex ? "✓ " : `${i + 1}. `}
              {STEP_LABEL[step]}
            </li>
          ))}
        </ol>
      </header>

      {champion && (
        <section className="mb-6 rounded-xl border border-accent bg-accent-soft/40 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-accent">{season.year} champion</div>
          <div className="text-xl font-bold">🏆 {champion.name}</div>
          <div className="text-sm text-muted">
            {recordLabel(champion)} · {pointsLabel(champion.pointsFor)} points for
          </div>
        </section>
      )}

      {canRun && <RunSeasonPanel season={season} leagueId={leagueId} />}

      {season.status !== "SETUP" && season.status !== "DRAFTING" && (
        <section className="mb-8">
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Standings</h2>
            {hasGames && (
              <span className="flex items-center gap-3">
                <Link href={`/fantasy/${leagueId}/${year}/recap`} className="text-xs text-accent hover:underline">
                  {year} in review →
                </Link>
                <Link href={`/fantasy/${leagueId}/${year}/scoreboard`} className="text-xs text-accent hover:underline">
                  Scoreboard →
                </Link>
              </span>
            )}
          </div>
          <div className="overflow-x-auto rounded-xl border border-edge bg-card">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-2 py-2">Team</th>
                  <th className="px-2 py-2 text-right">W-L{standings.some((s) => s.ties) ? "-T" : ""}</th>
                  <th className="px-2 py-2 text-right">PF</th>
                  <th className="px-2 py-2 text-right">PA</th>
                  <th className="px-3 py-2 text-right">Streak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {standings.map((s) => {
                  const t = teamById.get(s.teamId)!;
                  const inPlayoffs = s.rank <= playoffSize;
                  const mine = user !== null && t.owner?.id === user.id;
                  const lines = gameLines(s.teamId, season.matchups, nameOf, season.currentWeek);
                  return (
                    <tr key={s.teamId} className={inPlayoffs && season.status === "IN_SEASON" ? "" : "text-muted"}>
                      <td className="px-3 py-2 align-top tabular-nums">{s.rank}</td>
                      <td className="px-2 py-2">
                        <div className="flex items-center gap-2">
                          <TeamBadge team={t} size={22} champion={t.teamId === championTeamId} />
                          <TeamLink team={t} leagueId={leagueId} year={season.year} />
                          {t.isChampion && " 🏆"}
                          {mine && <span className="ml-2 rounded-full bg-accent-soft px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-accent">you</span>}
                        </div>
                        {(lines.next || lines.last) && (
                          <div className="mt-0.5 whitespace-nowrap text-xs text-muted">
                            {lines.next && <span className={season.status === "IN_SEASON" || season.status === "PLAYOFFS" ? "text-fg" : ""}>{lines.next === "bye" ? "bye this week" : lines.next}</span>}
                            {lines.next && lines.last && <span> · </span>}
                            {lines.last && <span>last: {lines.last}</span>}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-2 text-right align-top tabular-nums">
                        {s.wins}-{s.losses}
                        {standings.some((x) => x.ties) ? `-${s.ties}` : ""}
                      </td>
                      <td className="px-2 py-2 text-right align-top tabular-nums">{s.pointsFor.toFixed(1)}</td>
                      <td className="px-2 py-2 text-right align-top tabular-nums">{s.pointsAgainst.toFixed(1)}</td>
                      <td className="px-3 py-2 text-right align-top tabular-nums">{s.streak}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {season.status === "IN_SEASON" && <p className="mt-1 text-xs text-muted">Top {playoffSize} make the playoffs. Tiebreakers: wins, head-to-head, points for. &ldquo;vs&rdquo; is a home game, &ldquo;@&rdquo; is away.</p>}
        </section>
      )}
    </main>
  );
}

/** A season the league played elsewhere: the table the commissioner typed in, nothing to run. */
function ImportedSeasonPage({ season, leagueId, canRun }: { season: SeasonView; leagueId: string; canRun: boolean }) {
  const champion = season.teams.find((t) => t.isChampion);
  return (
    <main>
      <header className="mb-5">
        <h1 className="text-2xl font-bold">
          {season.league.name} · {season.year}
        </h1>
        <p className="mt-1 text-sm text-muted">
          Played {season.importedFrom ? `on ${season.importedFrom}` : "elsewhere"} — entered by the commissioner.
          {canRun && (
            <>
              {" "}
              <Link href={`/fantasy/${leagueId}/import?year=${season.year}`} className="text-accent hover:underline">
                Edit
              </Link>
            </>
          )}
        </p>
      </header>
      {champion && (
        <section className="mb-6 rounded-xl border border-accent bg-accent-soft/40 p-4">
          <div className="text-xs font-semibold uppercase tracking-wide text-accent">{season.year} champion</div>
          <div className="text-xl font-bold">🏆 {champion.name}</div>
          <div className="text-sm text-muted">
            {recordLabel(champion)} · {pointsLabel(champion.pointsFor)} points for
          </div>
        </section>
      )}
      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Final standings</h2>
        <ImportedSeasonTable teams={season.teams} leagueId={leagueId} year={season.year} />
        <p className="mt-1 text-xs text-muted">N/A = not entered. No games, rosters or draft are on record for this season.</p>
      </section>
    </main>
  );
}

export type { SeasonView };
