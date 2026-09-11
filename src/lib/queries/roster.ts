// Read-side queries for "my team" rosters.
import "server-only";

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

/** Latest threads (user posts and auto news alike) about the players on a user's team. */
export async function listRosterFeed(userId: string, limit = 8): Promise<ThreadSummary[]> {
  const rows = await prisma.thread.findMany({
    where: { player: { rosterEntries: { some: { userId } } } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: threadSelect(userId),
  });
  return rows.map(toSummary);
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
