// A player's game log, ESPN-card style: all 18 weeks with the opponent (or BYE), and the
// stat summary + fantasy points under the three common presets for the weeks that have
// been played and have a line. Pure; tested.

import { SCORING_PRESETS, scoreStatLine, type StatLine } from "@/lib/fantasy/scoring";

export const NFL_WEEKS = 18;

export type GameLogRow = {
  week: number;
  /** "vs KC", "@ BUF", "BYE", or null when the schedule isn't known. */
  opponent: string | null;
  bye: boolean;
  /** The NFL game is final (or there was no game). */
  isOver: boolean;
  kickoff: Date | null;
  /** A stat line exists for the week — the numbers below are meaningful. */
  played: boolean;
  simulated: boolean;
  source: string | null;
  /** "300 yds, 2 TD, 1 INT" — what the position's fans look at. Null until played. */
  summary: string | null;
  /** What he was projected for that week. Null everywhere until a projections feed exists. */
  projected: number | null;
  points: { standard: number; halfPpr: number; ppr: number } | null;
};

export type ScheduleGame = { week: number; homeTeam: string; awayTeam: string; kickoff: Date; isOver: boolean };
export type WeekLine = { line: StatLine; simulated: boolean; source: string | null };

export function pointsUnderPresets(line: StatLine): NonNullable<GameLogRow["points"]> {
  return {
    standard: scoreStatLine(line, SCORING_PRESETS.standard.rules),
    halfPpr: scoreStatLine(line, SCORING_PRESETS.halfPpr.rules),
    ppr: scoreStatLine(line, SCORING_PRESETS.ppr.rules),
  };
}

/**
 * Every week of the season for one player: the schedule says who he faces (his current
 * team's game — a mid-season trade would show the new team's slate, which is what people
 * expect), the stat lines say what he did.
 */
export function buildGameLog(input: {
  team: string | null;
  position: string;
  schedule: ScheduleGame[];
  lines: Map<number, WeekLine>;
  weeks?: number;
  /** Week → projected points, when something can project. */
  projections?: Map<number, number>;
}): GameLogRow[] {
  const weeks = input.weeks ?? NFL_WEEKS;
  const rows: GameLogRow[] = [];
  for (let week = 1; week <= weeks; week++) {
    const game = input.team ? input.schedule.find((g) => g.week === week && (g.homeTeam === input.team || g.awayTeam === input.team)) : undefined;
    const hasSchedule = input.schedule.some((g) => g.week === week);
    const bye = hasSchedule && input.team !== null && !game;
    const line = input.lines.get(week);
    const opponent = game ? `${game.homeTeam === input.team ? "vs" : "@"} ${game.homeTeam === input.team ? game.awayTeam : game.homeTeam}` : bye ? "BYE" : null;
    rows.push({
      week,
      opponent,
      bye,
      isOver: game ? game.isOver : bye,
      kickoff: game?.kickoff ?? null,
      played: line !== undefined,
      simulated: line?.simulated ?? false,
      source: line?.source ?? null,
      summary: line ? summarizeLine(input.position, line.line) : null,
      projected: input.projections?.get(week) ?? null,
      points: line ? pointsUnderPresets(line.line) : null,
    });
  }
  return rows;
}

const n = (v: number | null | undefined) => v ?? 0;

const FUMBLES = "fumbles lost";

/**
 * What the stat column can hold for a position, in the order summarizeLine() writes them.
 * A line only mentions what a player actually did, so without this list there is no way to
 * tell "no receptions" from "receptions aren't shown here" — and no way to read a dash.
 */
export function statCategories(position: string): string[] {
  switch (position) {
    case "QB":
      return ["pass yds", "pass TD", "INT", "rush yds", "rush TD", FUMBLES];
    case "RB":
      return ["rush yds", "rush TD", "receptions", "rec yds", "rec TD", FUMBLES];
    case "WR":
    case "TE":
      return ["receptions", "rec yds", "rec TD", "rush yds", "rush TD", FUMBLES];
    case "K":
      return ["FG made/attempted", "FG from 50+", "extra points", FUMBLES];
    case "DEF":
      return ["points allowed", "sacks", "INT", "fumble recoveries", "TD", "safeties"];
    default:
      return ["yards", "TD", FUMBLES];
  }
}

/** The stat summary for a position, ESPN-card style. Empty line → "DNP". */
export function summarizeLine(position: string, line: StatLine): string {
  const parts: string[] = [];
  const td = (count: number, label: string) => count > 0 && parts.push(`${count} ${label}`);
  switch (position) {
    case "QB":
      if (n(line.passingYards) || n(line.passingTd)) parts.push(`${n(line.passingYards)} pass yds`);
      td(n(line.passingTd), "TD");
      if (n(line.interception)) parts.push(`${n(line.interception)} INT`);
      if (n(line.rushingYards) >= 10 || n(line.rushingTd)) parts.push(`${n(line.rushingYards)} rush yds`);
      td(n(line.rushingTd), "rush TD");
      break;
    case "RB":
      if (n(line.rushingYards) || n(line.rushingTd)) parts.push(`${n(line.rushingYards)} rush yds`);
      td(n(line.rushingTd), "TD");
      if (n(line.reception)) parts.push(`${n(line.reception)} rec, ${n(line.receivingYards)} yds`);
      td(n(line.receivingTd), "rec TD");
      break;
    case "WR":
    case "TE":
      if (n(line.reception) || n(line.receivingYards)) parts.push(`${n(line.reception)} rec, ${n(line.receivingYards)} yds`);
      td(n(line.receivingTd), "TD");
      if (n(line.rushingYards) >= 10 || n(line.rushingTd)) parts.push(`${n(line.rushingYards)} rush yds`);
      td(n(line.rushingTd), "rush TD");
      break;
    case "K": {
      const made = n(line.fgMadeShort) + n(line.fgMadeMid) + n(line.fgMadeLong);
      const tries = made + n(line.fgMissed);
      if (tries) parts.push(`${made}/${tries} FG`);
      if (n(line.fgMadeLong)) parts.push(`${n(line.fgMadeLong)} from 50+`);
      if (n(line.xpMade)) parts.push(`${n(line.xpMade)} XP`);
      break;
    }
    case "DEF":
      if (line.pointsAllowed !== null && line.pointsAllowed !== undefined) parts.push(`${line.pointsAllowed} pts allowed`);
      if (n(line.sack)) parts.push(`${n(line.sack)} sk`);
      if (n(line.defInterception)) parts.push(`${n(line.defInterception)} INT`);
      if (n(line.fumbleRecovery)) parts.push(`${n(line.fumbleRecovery)} FR`);
      td(n(line.defTd), "TD");
      if (n(line.safety)) parts.push(`${n(line.safety)} safety`);
      break;
  }
  if (n(line.fumbleLost) && position !== "DEF") parts.push(`${n(line.fumbleLost)} fum lost`);
  return parts.length ? parts.join(", ") : "DNP";
}

/** Season totals over the weeks with a line — the last row of the log. */
export function totalPoints(rows: GameLogRow[]): NonNullable<GameLogRow["points"]> & { games: number } {
  const played = rows.filter((r) => r.points !== null);
  const sum = (k: keyof NonNullable<GameLogRow["points"]>) => Math.round(played.reduce((a, r) => a + r.points![k], 0) * 100) / 100;
  return { standard: sum("standard"), halfPpr: sum("halfPpr"), ppr: sum("ppr"), games: played.filter((r) => r.summary !== "DNP").length };
}
