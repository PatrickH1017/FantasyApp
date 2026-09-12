// Pull one NFL week from the stats feed into PlayerWeekStat. The second writer next to
// simulate.ts: same table, same shape, so scoreWeek() and everything downstream don't
// know or care which wrote a row. Overwrites simulated rows for the players it finds;
// leaves players the feed doesn't mention alone (they'll be simulated at scoring time as
// before). No `server-only` — scripts/stats.ts runs this from the terminal.

import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { fetchDefenseGames, fetchPlayerGames, fetchWeekGames, FEED_POSITIONS, isScrambled, mapDefenseGame, mapPlayerGame } from "@/lib/stats/sportsdataio";

export const FEED_SOURCE = "sportsdataio";

export type ImportWeekResult = {
  ok: true;
  year: number;
  week: number;
  /** The feed returned scrambled (trial) numbers; rows were stored as simulated. */
  scrambled: boolean;
  /** Rows written: players we could match, plus team defenses. */
  players: number;
  defenses: number;
  /** Feed players at fantasy positions we have no row for (not in the pool). */
  unmatched: number;
  /** Games in the week that had finished when fetched, out of all games. */
  gamesOver: number;
  games: number;
};

export function statsFeedConfigured(): boolean {
  return env.sportsDataIoKey.length > 0;
}

/** Fetch the week and upsert every line for a player (or defense) this app knows. */
export async function importWeekStats(year: number, week: number): Promise<ImportWeekResult | { ok: false; error: string }> {
  const key = env.sportsDataIoKey;
  if (!key) return { ok: false, error: "No stats feed configured (SPORTSDATAIO_API_KEY)." };
  if (!Number.isInteger(week) || week < 1 || week > 18) return { ok: false, error: "Week must be 1–18." };

  let games, defenses, schedule;
  try {
    [games, defenses, schedule] = await Promise.all([fetchPlayerGames(year, week, key), fetchDefenseGames(year, week, key), fetchWeekGames(year, week, key)]);
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "The stats feed didn't answer." };
  }
  const relevant = games.filter((g) => FEED_POSITIONS.has(g.Position));
  const scrambled = isScrambled(relevant, defenses);
  const source = scrambled ? `${FEED_SOURCE}-trial` : FEED_SOURCE;

  // Players join on SportsDataIO's id, which the daily Sleeper sync stores; defenses join
  // on the team abbreviation (their Player.id).
  const feedIds = relevant.map((g) => g.PlayerID);
  const known = await prisma.player.findMany({ where: { sportsDataId: { in: feedIds } }, select: { id: true, sportsDataId: true } });
  const idFor = new Map(known.map((p) => [p.sportsDataId!, p.id]));
  const defIds = new Set((await prisma.player.findMany({ where: { position: "DEF" }, select: { id: true } })).map((p) => p.id));

  const rows = [
    ...relevant.flatMap((g) => {
      const playerId = idFor.get(g.PlayerID);
      return playerId ? [{ playerId, ...mapPlayerGame(g) }] : [];
    }),
    ...defenses.flatMap((d) => (defIds.has(d.Team) ? [{ playerId: d.Team, ...mapDefenseGame(d) }] : [])),
  ];

  // One upsert per row in batched transactions; a player traded mid-week appears once.
  const seen = new Set<string>();
  const unique = rows.filter((r) => (seen.has(r.playerId) ? false : (seen.add(r.playerId), true)));
  for (let i = 0; i < unique.length; i += 50) {
    await prisma.$transaction(
      unique.slice(i, i + 50).map(({ playerId, ...stats }) =>
        prisma.playerWeekStat.upsert({
          where: { playerId_season_week: { playerId, season: year, week } },
          create: { playerId, season: year, week, ...stats, simulated: scrambled, source },
          update: { ...stats, simulated: scrambled, source },
        }),
      ),
    );
  }

  return {
    ok: true,
    year,
    week,
    scrambled,
    players: unique.filter((r) => r.pointsAllowed === null).length,
    defenses: unique.filter((r) => r.pointsAllowed !== null).length,
    unmatched: relevant.filter((g) => !idFor.has(g.PlayerID)).length,
    gamesOver: schedule.filter((g) => g.IsOver).length,
    games: schedule.length,
  };
}

/** Where a week's stats came from, for labelling box scores and game logs. */
export async function weekStatsProvenance(year: number, week: number): Promise<{ source: string | null; simulated: boolean } | null> {
  const rows = await prisma.playerWeekStat.groupBy({ by: ["source", "simulated"], where: { season: year, week }, _count: true });
  if (rows.length === 0) return null;
  // A real feed row anywhere in the week outranks the simulated filler around it.
  const real = rows.find((r) => !r.simulated);
  const feed = rows.find((r) => r.source !== null);
  return real ? { source: real.source, simulated: false } : { source: feed?.source ?? null, simulated: true };
}
