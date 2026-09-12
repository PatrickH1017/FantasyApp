import { SeasonControls } from "@/components/fantasy/FantasyControls";
import { effectivePlayoffTeams } from "@/lib/fantasy/standings";
import { statsFeedConfigured } from "@/lib/stats/import";
import type { SeasonView } from "@/lib/queries/fantasy";

/** What the season needs next, worked out from the matchups: the one source for both the standings and scoreboard pages. */
export function seasonProgress(season: SeasonView) {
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
  const playoffSize = effectivePlayoffTeams(season.league.playoffTeams, season.teams.length) ?? season.league.playoffTeams;
  return { regular, playoff, weeks, unscoredWeeks, currentRound, playoffRoundScored, picksLeft, playoffSize };
}

/** The commissioner's "what happens next" box: lottery, draft room, score the week, seed/advance the playoffs. */
export function RunSeasonPanel({ season, leagueId }: { season: SeasonView; leagueId: string }) {
  const p = seasonProgress(season);
  return (
    <section className="mb-6 rounded-xl border border-dashed border-accent bg-card p-4">
      <h2 className="mb-2 text-sm font-semibold">Run the season</h2>
      <SeasonControls
        leagueId={leagueId}
        year={season.year}
        seasonId={season.id}
        status={season.status}
        picksLeft={p.picksLeft}
        unscoredWeeks={p.unscoredWeeks}
        playoffRoundScored={p.playoffRoundScored}
        statsFeed={statsFeedConfigured()}
      />
      <p className="mt-2 text-xs text-muted">
        {season.status === "SETUP" && "The lottery sets draft positions at random, then the snake draft opens in the draft room with a pick clock."}
        {season.status === "DRAFTING" && `Picks are made in the draft room — on the clock, or automatically for teams on autopilot. When the last pick lands, rosters and the ${season.league.regularSeasonWeeks}-week schedule are generated.`}
        {season.status === "IN_SEASON" &&
          (statsFeedConfigured()
            ? `Pull the NFL week from the stats feed first, then score it: every starter's real line under this league's rules. Anyone the feed doesn't cover is simulated. Lineups lock when the week is scored. Week ${season.currentWeek ?? "—"} is up.`
            : `Each week is scored from every starter's stat line under this league's rules (stat lines are simulated until a real feed exists). Lineups lock when the week is scored. Week ${season.currentWeek ?? "—"} is up.`)}
        {season.status === "PLAYOFFS" && `${p.playoffSize}-team playoffs; the top seeds get a bye. A tie goes to the better seed. Lineups still count — set them before scoring the round.`}
        {season.status === "COMPLETE" && "Season over. Franchise history on the league hub now includes it."}
      </p>
    </section>
  );
}
