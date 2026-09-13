import Link from "next/link";
import { TeamBadge } from "@/components/fantasy/TeamBadge";
import { isStarterSlot } from "@/lib/fantasy/lineup";
import type { MatchupDetail } from "@/lib/queries/fantasy";

type Side = MatchupDetail["home"];

/**
 * The mini-scoreboard at the top of a box score: both teams, what they've scored, and what
 * they were projected for. The projection is the same placeholder the lineup carries (a
 * dash until a feed exists), but the shape is here so the header doesn't move when it
 * arrives. Live weeks add up the starters as games finish; a scored week uses the stored
 * total, which is the number the standings were built from.
 */
export function MatchupScoreBox({
  home,
  away,
  leagueId,
  year,
  weekLabel,
  scored,
  championTeamId = null,
}: {
  home: Side;
  away: Side;
  leagueId: string;
  year: string;
  weekLabel: string;
  scored: boolean;
  championTeamId?: string | null;
}) {
  const homePoints = pointsOf(home);
  const awayPoints = pointsOf(away);
  const margin = homePoints !== null && awayPoints !== null ? Math.abs(homePoints - awayPoints) : null;
  const homeAhead = homePoints !== null && awayPoints !== null && homePoints > awayPoints;
  const awayAhead = homePoints !== null && awayPoints !== null && awayPoints > homePoints;

  return (
    <section className="mb-5 rounded-xl border border-edge bg-card">
      <div className="flex items-stretch">
        <TeamSide side={home} leagueId={leagueId} year={year} points={homePoints} ahead={homeAhead} champion={home.teamSeasonId === championTeamId} />
        <div className="flex w-20 shrink-0 flex-col items-center justify-center border-x border-edge px-1 py-3 text-center">
          <span className="text-[10px] font-semibold uppercase tracking-wide text-muted">{weekLabel}</span>
          <span className="mt-0.5 text-xs font-medium">{scored ? "Final" : "Live"}</span>
          {margin !== null && <span className="mt-0.5 text-[10px] tabular-nums text-muted">by {margin.toFixed(1)}</span>}
        </div>
        <TeamSide side={away} leagueId={leagueId} year={year} points={awayPoints} ahead={awayAhead} champion={away.teamSeasonId === championTeamId} align="right" />
      </div>
    </section>
  );
}

function TeamSide({
  side,
  leagueId,
  year,
  points,
  ahead,
  champion,
  align = "left",
}: {
  side: Side;
  leagueId: string;
  year: string;
  points: number | null;
  ahead: boolean;
  champion: boolean;
  align?: "left" | "right";
}) {
  const projected = projectedOf(side);
  return (
    <div className={`flex min-w-0 flex-1 flex-col gap-1 px-3 py-3 ${align === "right" ? "items-end text-right" : "items-start"}`}>
      <div className={`flex min-w-0 items-center gap-2 ${align === "right" ? "flex-row-reverse" : ""}`}>
        <TeamBadge team={side} size={28} champion={champion} />
        <Link href={`/fantasy/${leagueId}/${year}/teams/${side.teamSeasonId}`} className="min-w-0 truncate text-sm font-semibold hover:underline">
          {side.name}
        </Link>
      </div>
      <div className={`text-3xl font-bold tabular-nums ${ahead ? "text-accent" : ""}`}>{points === null ? "—" : points.toFixed(1)}</div>
      <div className="text-[11px] text-muted">Proj {projected === null ? "—" : projected.toFixed(1)}</div>
    </div>
  );
}

/** The stored total once a week is scored; before that, what the starters have so far. */
function pointsOf(side: Side): number | null {
  if (side.score !== null) return side.score;
  const starters = (side.lineup?.entries ?? []).filter((e) => isStarterSlot(e.slot));
  const live = starters.flatMap((e) => (e.points ?? e.stat?.points) ?? []);
  return live.length > 0 ? Math.round(live.reduce((a, n) => a + n, 0) * 100) / 100 : null;
}

function projectedOf(side: Side): number | null {
  const starters = (side.lineup?.entries ?? []).filter((e) => isStarterSlot(e.slot));
  const numbers = starters.flatMap((e) => e.projected ?? []);
  return numbers.length > 0 ? Math.round(numbers.reduce((a, n) => a + n, 0) * 100) / 100 : null;
}
