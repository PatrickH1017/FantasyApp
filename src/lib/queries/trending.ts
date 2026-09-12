// "Trending now" for the homepage: who has the most LeagueWinner activity in the last N hours,
// backfilled with Sleeper's most-added players when the site itself is quiet (cold start).
import "server-only";

import { prisma } from "@/lib/prisma";
import { playerSummarySelect, type PlayerSummary } from "@/lib/queries/players";

export type ActivityCounts = {
  userThreads: number;
  seededThreads: number;
  comments: number;
  votes: number;
};

export type TrendingEntry = {
  player: PlayerSummary;
  /** Weighted activity score; 0 when the entry comes purely from Sleeper's trending list. */
  activityScore: number;
  activity: ActivityCounts;
};

/** Weights are deliberately simple; tune here, not in the UI. */
export const ACTIVITY_WEIGHTS = {
  userThread: 3,
  seededThread: 1,
  comment: 2,
  vote: 1,
} as const;

export function scoreActivity(a: ActivityCounts): number {
  return (
    a.userThreads * ACTIVITY_WEIGHTS.userThread +
    a.seededThreads * ACTIVITY_WEIGHTS.seededThread +
    a.comments * ACTIVITY_WEIGHTS.comment +
    a.votes * ACTIVITY_WEIGHTS.vote
  );
}

const EMPTY: ActivityCounts = { userThreads: 0, seededThreads: 0, comments: 0, votes: 0 };

export async function getTrendingPlayers(limit = 8, lookbackHours = 48): Promise<TrendingEntry[]> {
  const since = new Date(Date.now() - lookbackHours * 60 * 60 * 1000);

  // A thread about several players counts for each of them; a general post for none.
  const [recentTags, recentComments, recentVotes] = await Promise.all([
    prisma.threadPlayer.findMany({
      where: { thread: { createdAt: { gte: since } } },
      select: { playerId: true, thread: { select: { isSystemSeeded: true } } },
      take: 5000,
    }),
    prisma.comment.findMany({
      where: { createdAt: { gte: since } },
      select: { thread: { select: { players: { select: { playerId: true } } } } },
      take: 5000,
    }),
    prisma.vote.findMany({
      where: { createdAt: { gte: since } },
      select: { thread: { select: { players: { select: { playerId: true } } } } },
      take: 5000,
    }),
  ]);

  const counts = new Map<string, ActivityCounts>();
  const bump = (playerId: string, patch: Partial<ActivityCounts>) => {
    const cur = counts.get(playerId) ?? { ...EMPTY };
    counts.set(playerId, {
      userThreads: cur.userThreads + (patch.userThreads ?? 0),
      seededThreads: cur.seededThreads + (patch.seededThreads ?? 0),
      comments: cur.comments + (patch.comments ?? 0),
      votes: cur.votes + (patch.votes ?? 0),
    });
  };
  for (const t of recentTags) bump(t.playerId, t.thread.isSystemSeeded ? { seededThreads: 1 } : { userThreads: 1 });
  for (const c of recentComments) for (const p of c.thread.players) bump(p.playerId, { comments: 1 });
  for (const v of recentVotes) for (const p of v.thread.players) bump(p.playerId, { votes: 1 });

  const ranked = [...counts.entries()]
    .map(([playerId, activity]) => ({ playerId, activity, activityScore: scoreActivity(activity) }))
    .filter((e) => e.activityScore > 0)
    .sort((a, b) => b.activityScore - a.activityScore)
    .slice(0, limit);

  // Backfill from Sleeper's most-added list so the strip is never empty.
  const remaining = limit - ranked.length;
  const backfill =
    remaining > 0
      ? await prisma.player.findMany({
          where: {
            isTracked: true,
            trendingAdds: { not: null },
            id: { notIn: ranked.map((r) => r.playerId) },
          },
          orderBy: { trendingAdds: "desc" },
          take: remaining,
          select: playerSummarySelect,
        })
      : [];

  const players = await prisma.player.findMany({
    where: { id: { in: ranked.map((r) => r.playerId) } },
    select: playerSummarySelect,
  });
  const byId = new Map(players.map((p) => [p.id, p]));

  const entries: TrendingEntry[] = [];
  for (const r of ranked) {
    const player = byId.get(r.playerId);
    if (player) entries.push({ player, activityScore: r.activityScore, activity: r.activity });
  }
  for (const player of backfill) {
    entries.push({ player, activityScore: 0, activity: { ...EMPTY } });
  }
  return entries;
}
