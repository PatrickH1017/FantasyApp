// Daily job: the NFL regular-season schedule (18 weeks) from ESPN's public scoreboard into
// NflGame — kickoffs, opponents, and which games are final. Cheap (18 small requests) and
// idempotent; game logs read it to show every week's opponent and the byes.

import { prisma } from "@/lib/prisma";
import { fetchWeekSchedule } from "@/lib/espn";
import { seasonYearFor } from "@/lib/league-winner";

export const NFL_WEEKS = 18;

export type SyncScheduleResult = { season: number; games: number; weeksFetched: number; durationMs: number };

export async function syncSchedule(season: number = seasonYearFor()): Promise<SyncScheduleResult> {
  const started = Date.now();
  let games = 0;
  let weeksFetched = 0;
  for (let week = 1; week <= NFL_WEEKS; week++) {
    let list;
    try {
      list = await fetchWeekSchedule(season, week);
    } catch (err) {
      // One bad week shouldn't lose the rest; the next run fills it in.
      console.error(`[sync/schedule] week ${week} failed`, err);
      continue;
    }
    weeksFetched++;
    if (list.length === 0) continue;
    await prisma.$transaction(
      list.map((g) =>
        prisma.nflGame.upsert({
          where: { id: g.id },
          create: g,
          update: { week: g.week, homeTeam: g.homeTeam, awayTeam: g.awayTeam, kickoff: g.kickoff, isOver: g.isOver, homeScore: g.homeScore, awayScore: g.awayScore },
        }),
      ),
    );
    games += list.length;
  }
  return { season, games, weeksFetched, durationMs: Date.now() - started };
}
