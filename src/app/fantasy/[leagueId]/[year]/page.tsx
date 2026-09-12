import { requireFantasyAdmin } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScoreForm, SeasonControls } from "@/components/fantasy/FantasyControls";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { ImportedSeasonTable } from "@/components/fantasy/ImportedSeasonTable";
import { pointsLabel, recordLabel } from "@/lib/fantasy/history";
import { computeStandings, effectivePlayoffTeams } from "@/lib/fantasy/standings";
import { getSeason, type MatchupView, type SeasonView, type TeamSeasonView } from "@/lib/queries/fantasy";

type Props = { params: Promise<{ leagueId: string; year: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  await requireFantasyAdmin();
  const { leagueId, year } = await params;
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

export default async function SeasonPage({ params }: Props) {
  await requireFantasyAdmin();
  const { leagueId, year } = await params;
  const season = await getSeason(leagueId, Number(year));
  if (!season) notFound();
  if (season.imported) return <ImportedSeasonPage season={season} leagueId={leagueId} />;

  const teamById = new Map(season.teams.map((t) => [t.id, t]));
  const regular = season.matchups.filter((m) => !m.isPlayoff);
  const playoff = season.matchups.filter((m) => m.isPlayoff);
  const weeks = [...new Set(regular.map((m) => m.week))].sort((a, b) => a - b);
  const unscoredWeeks =
    season.status === "PLAYOFFS"
      ? [...new Set(playoff.filter((m) => m.homeScore === null).map((m) => m.week))]
      : weeks.filter((w) => regular.some((m) => m.week === w && m.homeScore === null));
  const currentRound = playoff.length ? Math.max(...playoff.map((m) => m.playoffRound ?? 1)) : 0;
  const playoffRoundScored = playoff.filter((m) => m.playoffRound === currentRound).every((m) => m.homeScore !== null);
  const picksLeft = season.draft ? season.draft.totalPicks - season.draft.picks.length : 0;
  const standings = computeStandings(
    season.teams.map((t) => t.id),
    season.matchups.map((m) => ({ week: m.week, homeId: m.homeId, awayId: m.awayId, homeScore: m.homeScore, awayScore: m.awayScore, isPlayoff: m.isPlayoff })),
  );
  const champion = season.teams.find((t) => t.isChampion);
  const playoffSize = effectivePlayoffTeams(season.league.playoffTeams, season.teams.length) ?? season.league.playoffTeams;
  const stepIndex = STEPS.indexOf(season.status as (typeof STEPS)[number]);

  return (
    <main>
      <header className="mb-5">
        <Link href={`/fantasy/${leagueId}`} className="text-sm text-muted hover:underline">
          ← {season.league.name}
        </Link>
        <h1 className="mt-1 text-2xl font-bold">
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

      <section className="mb-6 rounded-xl border border-dashed border-accent bg-card p-4">
        <h2 className="mb-2 text-sm font-semibold">Run the season</h2>
        <SeasonControls
          leagueId={leagueId}
          year={season.year}
          seasonId={season.id}
          status={season.status}
          picksLeft={picksLeft}
          unscoredWeeks={unscoredWeeks}
          playoffRoundScored={playoffRoundScored}
        />
        <p className="mt-2 text-xs text-muted">
          {season.status === "SETUP" && "The lottery sets draft positions at random, then the snake draft opens in the draft room with a pick clock."}
          {season.status === "DRAFTING" && `Picks are made in the draft room — on the clock, or automatically for teams on autopilot. When the last pick lands, rosters and the ${season.league.regularSeasonWeeks}-week schedule are generated.`}
          {season.status === "IN_SEASON" && `Each week is scored from every starter's stat line under this league's rules (stat lines are simulated until a real feed exists). Lineups are set from each team's page and lock when the week is scored. Week ${season.currentWeek ?? "—"} is up.`}
          {season.status === "PLAYOFFS" && `${playoffSize}-team playoffs; the top seeds get a bye. A tie goes to the better seed. Lineups still count — set them before scoring the round.`}
          {season.status === "COMPLETE" && "Season over. Franchise history on the league page now includes it."}
        </p>
      </section>

      {season.status !== "SETUP" && season.status !== "DRAFTING" && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Standings</h2>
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
                  return (
                    <tr key={s.teamId} className={inPlayoffs && season.status === "IN_SEASON" ? "" : "text-muted"}>
                      <td className="px-3 py-2 tabular-nums">{s.rank}</td>
                      <td className="px-2 py-2">
                        <TeamLink team={t} leagueId={leagueId} year={season.year} />
                        {t.isChampion && " 🏆"}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {s.wins}-{s.losses}
                        {standings.some((x) => x.ties) ? `-${s.ties}` : ""}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{s.pointsFor.toFixed(1)}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{s.pointsAgainst.toFixed(1)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{s.streak}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {season.status === "IN_SEASON" && <p className="mt-1 text-xs text-muted">Top {playoffSize} make the playoffs. Tiebreakers: wins, head-to-head, points for.</p>}
        </section>
      )}

      {playoff.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Playoffs</h2>
          {[...new Set(playoff.map((m) => m.playoffRound))].map((round) => (
            <div key={round} className="mb-3">
              <div className="mb-1 text-xs font-semibold text-muted">Round {round}</div>
              <MatchupList matchups={playoff.filter((m) => m.playoffRound === round)} teamById={teamById} leagueId={leagueId} year={season.year} editable={season.status === "PLAYOFFS" && round === currentRound} />
            </div>
          ))}
        </section>
      )}

      {weeks.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Schedule &amp; results</h2>
          <div className="space-y-3">
            {weeks.map((week) => (
              <details key={week} open={unscoredWeeks[0] === week || (season.status !== "IN_SEASON" && week === weeks[weeks.length - 1])}>
                <summary className="cursor-pointer text-sm font-medium">
                  Week {week}
                  {regular.some((m) => m.week === week && m.homeScore === null) && <span className="ml-2 text-xs font-normal text-muted">not scored</span>}
                </summary>
                <div className="mt-2">
                  <MatchupList matchups={regular.filter((m) => m.week === week)} teamById={teamById} leagueId={leagueId} year={season.year} editable={season.status === "IN_SEASON"} />
                </div>
              </details>
            ))}
          </div>
        </section>
      )}

      {season.draft && (
        <section className="mb-8">
          <h2 className="mb-2 flex items-baseline justify-between text-sm font-semibold uppercase tracking-wide text-muted">
            <span>
              Draft
              <span className="ml-2 font-normal normal-case tracking-normal">
                {season.draft.picks.length} of {season.draft.totalPicks} picks · snake
              </span>
            </span>
            <Link href={`/fantasy/${leagueId}/${season.year}/draft`} className="text-xs font-normal normal-case tracking-normal hover:underline">
              {season.draft.status === "COMPLETE" ? "draft room (recap)" : "draft room →"}
            </Link>
          </h2>
          <div className="mb-3 flex flex-wrap gap-2 text-xs">
            {season.teams.map((t) => (
              <span key={t.id} className="rounded-full border border-edge px-2 py-0.5">
                <span className="text-muted">#{t.draftPosition}</span> <TeamLink team={t} leagueId={leagueId} year={season.year} />
              </span>
            ))}
          </div>
          {season.draft.picks.length > 0 && (
            <ol className="max-h-[28rem] divide-y divide-edge overflow-y-auto rounded-xl border border-edge bg-card text-sm">
              {season.draft.picks.map((p) => (
                <li key={p.pickNumber} className="flex items-center gap-3 px-3 py-1.5">
                  <span className="w-12 shrink-0 text-xs tabular-nums text-muted">
                    {p.round}.{String(p.pickNumber - (p.round - 1) * season.teams.length).padStart(2, "0")}
                  </span>
                  <PlayerAvatar name={p.player.name} photoUrl={p.player.photoUrl} size={24} injuryStatus={p.player.injuryStatus} />
                  <Link href={`/players/${p.player.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">
                    {p.player.name}
                  </Link>
                  <span className="text-xs text-muted">
                    {p.player.position} · {p.player.team ?? "FA"}
                  </span>
                  <span className="hidden max-w-32 truncate text-xs text-muted sm:inline">{teamById.get(p.teamSeasonId)?.name}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </main>
  );
}

/** A season the league played elsewhere: the table the commissioner typed in, nothing to run. */
function ImportedSeasonPage({ season, leagueId }: { season: SeasonView; leagueId: string }) {
  const champion = season.teams.find((t) => t.isChampion);
  return (
    <main>
      <header className="mb-5">
        <Link href={`/fantasy/${leagueId}`} className="text-sm text-muted hover:underline">
          ← {season.league.name}
        </Link>
        <h1 className="mt-1 text-2xl font-bold">
          {season.league.name} · {season.year}
        </h1>
        <p className="mt-1 text-sm text-muted">
          Played {season.importedFrom ? `on ${season.importedFrom}` : "elsewhere"} — entered by the commissioner.{" "}
          <Link href={`/fantasy/${leagueId}/import?year=${season.year}`} className="text-accent hover:underline">
            Edit
          </Link>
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

function TeamLink({ team, leagueId, year }: { team: TeamSeasonView; leagueId: string; year: number }) {
  return (
    <Link href={`/fantasy/${leagueId}/${year}/teams/${team.id}`} className="font-medium hover:underline">
      {team.name}
    </Link>
  );
}

function MatchupList({
  matchups,
  teamById,
  leagueId,
  year,
  editable,
}: {
  matchups: MatchupView[];
  teamById: Map<string, TeamSeasonView>;
  leagueId: string;
  year: number;
  editable: boolean;
}) {
  return (
    <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card text-sm">
      {matchups.map((m) => {
        const home = teamById.get(m.homeId)!;
        const away = teamById.get(m.awayId)!;
        const bye = m.homeId === m.awayId;
        const scored = m.homeScore !== null && m.awayScore !== null;
        const homeWon = scored && m.homeScore! > m.awayScore!;
        const awayWon = scored && m.awayScore! > m.homeScore!;
        return (
          <li key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2">
            {bye ? (
              <span>
                <TeamLink team={home} leagueId={leagueId} year={year} /> <span className="text-xs text-muted">— bye</span>
              </span>
            ) : (
              <>
                <span className={`min-w-0 flex-1 ${awayWon ? "text-muted" : ""}`}>
                  <TeamLink team={home} leagueId={leagueId} year={year} />
                  {scored && <span className="ml-2 tabular-nums">{m.homeScore!.toFixed(1)}</span>}
                </span>
                <span className="text-xs text-muted">vs</span>
                <span className={`min-w-0 flex-1 ${homeWon ? "text-muted" : ""}`}>
                  <TeamLink team={away} leagueId={leagueId} year={year} />
                  {scored && <span className="ml-2 tabular-nums">{m.awayScore!.toFixed(1)}</span>}
                </span>
                <Link href={`/fantasy/${leagueId}/${year}/matchups/${m.id}`} className="text-xs text-muted hover:text-fg hover:underline">
                  {scored ? "box score" : "lineups"}
                </Link>
                {editable && <ScoreForm leagueId={leagueId} year={year} matchupId={m.id} homeScore={m.homeScore} awayScore={m.awayScore} />}
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export type { SeasonView };
