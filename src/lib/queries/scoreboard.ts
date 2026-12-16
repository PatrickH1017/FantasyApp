// The live NFL scoreboard for the rail's right side (DESIGN_NOTES §11): this week's games
// with scores and where each one stands. Reads NflGame (the daily schedule sync's rows) and,
// while any game is on, refreshes them from ESPN's free scoreboard — the same endpoint the
// sync uses, which updates during play. The refresh is throttled per server instance and
// writes the new scores back, so team records and pages see finals without waiting for
// the nightly job.
import "server-only";

import { prisma } from "@/lib/prisma";
import { fetchWeekScoreboard, type EspnScoreboardGame } from "@/lib/espn";
import { seasonYearFor } from "@/lib/league-winner";
import { computeRecord, currentNflWeek, formatRecord, GAME_WINDOW_MS } from "@/lib/teams";

export type ScoreboardGame = {
  id: string;
  homeTeam: string;
  awayTeam: string;
  /** Each team's record this season, "9-5" or "9-4-1". */
  homeRecord: string;
  awayRecord: string;
  kickoff: string;
  state: "pre" | "in" | "post";
  /** "10:32 - 3rd", "Final", "Sun 1:00 PM" — ESPN's line when fresh, otherwise null and the client formats the kickoff. */
  detail: string | null;
  homeScore: number | null;
  awayScore: number | null;
};

export type Scoreboard = {
  season: number;
  week: number;
  games: ScoreboardGame[];
  /** True when at least one game is being played — the client polls only then. */
  live: boolean;
};

/** Don't hit ESPN more often than this from one server instance, however many people are looking. */
const REFRESH_MIN_MS = 30_000;
let lastRefresh = { key: "", at: 0, games: [] as EspnScoreboardGame[] };

export async function getScoreboard(now: Date = new Date()): Promise<Scoreboard | null> {
  const season = seasonYearFor(now);
  const all = await prisma.nflGame.findMany({
    where: { season },
    select: { id: true, week: true, kickoff: true, homeTeam: true, awayTeam: true, isOver: true, homeScore: true, awayScore: true },
  });
  const week = currentNflWeek(all, now);
  if (week === null) return null;

  const rows = await prisma.nflGame.findMany({ where: { season, week }, orderBy: { kickoff: "asc" } });
  const inWindow = (g: { kickoff: Date; isOver: boolean }) => !g.isOver && g.kickoff.getTime() <= now.getTime() && now.getTime() < g.kickoff.getTime() + GAME_WINDOW_MS;
  const anyLive = rows.some(inWindow);

  // Fresh ESPN state only while something is on (or a game ended without a score yet) —
  // outside those windows the nightly sync's rows are the truth and nothing changes.
  let fresh: Map<string, EspnScoreboardGame> | null = null;
  if (anyLive || rows.some((g) => g.isOver && g.homeScore === null)) {
    const key = `${season}:${week}`;
    if (lastRefresh.key !== key || now.getTime() - lastRefresh.at > REFRESH_MIN_MS) {
      try {
        const games = await fetchWeekScoreboard(season, week);
        lastRefresh = { key, at: now.getTime(), games };
        await writeBack(rows, games);
      } catch (err) {
        console.error("[scoreboard] ESPN refresh failed", err);
      }
    }
    if (lastRefresh.key === key) fresh = new Map(lastRefresh.games.map((g) => [g.id, g]));
  }

  // `all` was read before the refresh above, so a game ESPN has just called final counts from there.
  const results = all.map((g) => {
    const live = fresh?.get(g.id);
    return live?.isOver ? { ...g, isOver: true, homeScore: live.homeScore, awayScore: live.awayScore } : g;
  });
  const record = (team: string) => formatRecord(computeRecord(results, team));

  const games: ScoreboardGame[] = rows.map((g) => {
    const live = fresh?.get(g.id);
    return {
      id: g.id,
      homeTeam: g.homeTeam,
      awayTeam: g.awayTeam,
      homeRecord: record(g.homeTeam),
      awayRecord: record(g.awayTeam),
      kickoff: g.kickoff.toISOString(),
      state: live ? live.state : g.isOver ? "post" : inWindow(g) ? "in" : "pre",
      detail: live?.detail ?? (g.isOver ? "Final" : null),
      homeScore: live ? live.homeScore : g.homeScore,
      awayScore: live ? live.awayScore : g.awayScore,
    };
  });
  return { season, week, games, live: games.some((g) => g.state === "in") };
}

/** Store what changed so records, team pages and game logs see it before the nightly sync. */
async function writeBack(rows: { id: string; isOver: boolean; homeScore: number | null; awayScore: number | null }[], games: EspnScoreboardGame[]) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const changed = games.filter((g) => {
    const r = byId.get(g.id);
    return r && (r.isOver !== g.isOver || r.homeScore !== g.homeScore || r.awayScore !== g.awayScore);
  });
  if (changed.length === 0) return;
  await prisma.$transaction(
    changed.map((g) => prisma.nflGame.update({ where: { id: g.id }, data: { isOver: g.isOver, homeScore: g.homeScore, awayScore: g.awayScore } })),
  );
}
