// Read-side queries for "my players" — the watchlist roster (RosterEntry).
import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { playerSummarySelect, type PlayerSummary } from "@/lib/queries/players";
import { threadSelect, toSummary, type ThreadSummary } from "@/lib/queries/threads";
import { sortRoster } from "@/lib/roster";

/** Players on a user's team, in lineup order (QB, RB, WR, TE, then by Sleeper rank). */
export async function getRoster(userId: string): Promise<PlayerSummary[]> {
  const rows = await prisma.rosterEntry.findMany({
    where: { userId },
    select: { player: { select: playerSummarySelect } },
  });
  return sortRoster(rows.map((r) => r.player));
}

export async function getRosterIds(userId: string): Promise<string[]> {
  const rows = await prisma.rosterEntry.findMany({ where: { userId }, select: { playerId: true } });
  return rows.map((r) => r.playerId);
}

/**
 * The latest `perPlayer` threads for *each* player on a user's team, newest first.
 * Fetching per player (rather than the newest N overall) is what lets the homepage
 * filter chips work without another request: a quiet player still has their own recent
 * posts in the payload even when louder teammates dominate the overall feed.
 */
export async function listRosterFeedPerPlayer(userId: string, perPlayer = 5): Promise<ThreadSummary[]> {
  // "Top N per group" needs a window function; Prisma's query API can't express it.
  const ids = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT id FROM (
      SELECT t.id,
             row_number() OVER (PARTITION BY tp."playerId" ORDER BY t."createdAt" DESC) AS rn
      FROM "Thread" t
      JOIN "ThreadPlayer" tp ON tp."threadId" = t.id
      JOIN "RosterEntry" r ON r."playerId" = tp."playerId" AND r."userId" = ${userId}
      WHERE t."kind" = 'THREAD'
    ) ranked
    WHERE rn <= ${perPlayer}
  `);
  if (ids.length === 0) return [];

  const rows = await prisma.thread.findMany({
    where: { id: { in: ids.map((r) => r.id) } },
    select: threadSelect(userId),
  });
  return rows.map(toSummary).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** How many teams a player is on (public and private alike — it's an aggregate, not a list). */
export async function countRosteredBy(playerId: string): Promise<number> {
  return prisma.rosterEntry.count({ where: { playerId } });
}

export async function isOnRoster(userId: string, playerId: string): Promise<boolean> {
  const row = await prisma.rosterEntry.findUnique({
    where: { userId_playerId: { userId, playerId } },
    select: { userId: true },
  });
  return Boolean(row);
}
