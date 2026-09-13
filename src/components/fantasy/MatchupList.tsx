import Link from "next/link";
import { ScoreForm } from "@/components/fantasy/FantasyControls";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import type { MatchupView, TeamSeasonView } from "@/lib/queries/fantasy";

type Props = {
  matchups: MatchupView[];
  teamById: Map<string, TeamSeasonView>;
  leagueId: string;
  year: number;
  /** Show the commissioner's score-entry form on each game. */
  editable: boolean;
  /** Highlight this team's game (the viewer's). */
  highlightTeamId?: string | null;
  /** The franchise defending the title — it wears a crown wherever it appears. */
  championTeamId?: string | null;
};

/**
 * One week's games as scoreboard cards: home on top, away below, winner bold. The whole
 * card opens the box score, ESPN-style — a link stretched across it, with the team names
 * and the commissioner's score form lifted above so they still do their own thing.
 */
export function MatchupList({ matchups, teamById, leagueId, year, editable, highlightTeamId, championTeamId = null }: Props) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {matchups.map((m) => {
        const home = teamById.get(m.homeId)!;
        const away = teamById.get(m.awayId)!;
        const bye = m.homeId === m.awayId;
        const scored = m.homeScore !== null && m.awayScore !== null;
        const homeWon = scored && m.homeScore! > m.awayScore!;
        const awayWon = scored && m.awayScore! > m.homeScore!;
        const mine = highlightTeamId !== null && (m.homeId === highlightTeamId || m.awayId === highlightTeamId);
        return (
          <li key={m.id} className={`relative rounded-xl border bg-card p-3 transition-colors ${mine ? "border-accent" : "border-edge hover:border-accent"}`}>
            {bye ? (
              <div className="flex items-center gap-2 text-sm">
                <TeamBadge team={home} size={22} champion={home.teamId === championTeamId} />
                <TeamLink team={home} leagueId={leagueId} year={year} />
                <span className="flex-1" />
                <span className="text-xs text-muted">bye</span>
              </div>
            ) : (
              <>
                {/* Covers the card; anything that needs its own click sits above it. */}
                <Link
                  href={`/fantasy/${leagueId}/${year}/matchups/${m.id}`}
                  aria-label={`${home.name} vs ${away.name} — ${scored ? "box score" : "lineups"}`}
                  className="absolute inset-0 rounded-xl"
                />
                <Row team={home} score={m.homeScore} won={homeWon} lost={awayWon} leagueId={leagueId} year={year} label="vs" champion={home.teamId === championTeamId} />
                <Row team={away} score={m.awayScore} won={awayWon} lost={homeWon} leagueId={leagueId} year={year} label="@" champion={away.teamId === championTeamId} />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-edge pt-2 text-xs text-muted">
                  <span>{scored ? `Final · decided by ${Math.abs(m.homeScore! - m.awayScore!).toFixed(1)} · box score` : "Lineups"}</span>
                  {editable && (
                    <span className="relative z-10">
                      <ScoreForm leagueId={leagueId} year={year} matchupId={m.id} homeScore={m.homeScore} awayScore={m.awayScore} />
                    </span>
                  )}
                </div>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Row({
  team,
  score,
  won,
  lost,
  leagueId,
  year,
  label,
  champion = false,
}: {
  team: TeamSeasonView;
  score: number | null;
  won: boolean;
  lost: boolean;
  leagueId: string;
  year: number;
  label: "vs" | "@";
  champion?: boolean;
}) {
  return (
    <div className={`flex items-center gap-2 py-1 text-sm ${lost ? "text-muted" : ""}`}>
      <span className="w-5 shrink-0 text-xs text-muted">{label}</span>
      <TeamBadge team={team} size={22} champion={champion} />
      <span className="relative z-10 min-w-0 flex-1 truncate">
        <TeamLink team={team} leagueId={leagueId} year={year} />
      </span>
      {score !== null && <span className={`tabular-nums ${won ? "font-semibold" : ""}`}>{score.toFixed(1)}</span>}
      {won && <span className="w-4 text-xs font-semibold text-accent">W</span>}
      {!won && score !== null && <span className="w-4" />}
    </div>
  );
}

export function TeamLink({ team, leagueId, year }: { team: TeamSeasonView; leagueId: string; year: number }) {
  return (
    <Link href={`/fantasy/${leagueId}/${year}/teams/${team.id}`} className="font-medium hover:underline">
      {team.name}
    </Link>
  );
}
