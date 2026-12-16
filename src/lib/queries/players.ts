// Read-side queries for players. Pages and the JSON API both go through here so the
// shapes stay identical for the web app and a future mobile client.
import "server-only";

import { prisma } from "@/lib/prisma";
import { SEARCH_MAX } from "@/lib/queries/search-shared";
import { buildGameLog, type GameLogRow } from "@/lib/fantasy/gamelog";
import { seasonYearFor } from "@/lib/league-winner";
import { statLineFromRow } from "@/lib/fantasy/scoring";
import { timeAgo } from "@/lib/format";
import { OFFICIAL_SEED_PREFIXES, playerUpdateLine, seedKind, type SeedKind } from "@/lib/seed-kinds";
import { fetchPositionRanks } from "@/lib/sleeper";
import type { Prisma } from "@/generated/prisma/client";

export const playerSummarySelect = {
  id: true,
  name: true,
  team: true,
  position: true,
  number: true,
  injuryStatus: true,
  injuryBodyPart: true,
  photoUrl: true,
  searchRank: true,
  trendingAdds: true,
  _count: { select: { threads: true } },
} satisfies Prisma.PlayerSelect;

export type PlayerSummary = Prisma.PlayerGetPayload<{ select: typeof playerSummarySelect }>;

export type ListPlayersOptions = {
  /** Case-insensitive substring on name. */
  q?: string;
  position?: string;
  /** Include players that fell out of the tracked set. Default false. */
  includeUntracked?: boolean;
  limit?: number;
};

export async function listPlayers(opts: ListPlayersOptions = {}): Promise<PlayerSummary[]> {
  const q = opts.q?.trim().slice(0, SEARCH_MAX);
  return prisma.player.findMany({
    where: {
      ...(opts.includeUntracked ? {} : { isTracked: true }),
      ...(opts.position ? { position: opts.position } : {}),
      ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
    },
    // Nulls sort last in Postgres ascending order, so unranked players trail the list.
    orderBy: [{ searchRank: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    take: opts.limit,
    select: playerSummarySelect,
  });
}

const RANKS_TTL_MS = 6 * 60 * 60 * 1000;
const RANKS_RETRY_MS = 5 * 60 * 1000;
let positionRanks = { season: 0, expires: 0, ranks: {} as Record<string, number> };

/**
 * Each player's fantasy rank at his position this season, by player id. From Sleeper,
 * held in memory per server instance. If Sleeper is down the last copy is used (or none),
 * and it's asked again in a few minutes.
 */
export async function getPositionRanks(now: Date = new Date()): Promise<Record<string, number>> {
  const season = seasonYearFor(now);
  if (positionRanks.season === season && now.getTime() < positionRanks.expires) return positionRanks.ranks;
  try {
    positionRanks = { season, expires: now.getTime() + RANKS_TTL_MS, ranks: await fetchPositionRanks(season) };
  } catch (err) {
    console.error("[players] position ranks failed", err);
    positionRanks = { season, expires: now.getTime() + RANKS_RETRY_MS, ranks: positionRanks.season === season ? positionRanks.ranks : {} };
  }
  return positionRanks.ranks;
}

/** The newest thing that happened to a player, ready to show in a list row. */
export type PlayerUpdate = {
  kind: SeedKind;
  text: string;
  /** "3 days ago" — worded on the server, so the client component can't disagree at hydration. */
  when: string;
};

/** Each tracked player's newest official post (injury, clearance, team change, headline), by player id. */
export async function listLatestPlayerUpdates(): Promise<Record<string, PlayerUpdate>> {
  const rows = await prisma.thread.findMany({
    where: {
      isSystemSeeded: true,
      player: { isTracked: true },
      OR: OFFICIAL_SEED_PREFIXES.map((prefix) => ({ seedKey: { startsWith: prefix } })),
    },
    orderBy: { createdAt: "desc" },
    distinct: ["playerId"],
    select: { playerId: true, title: true, seedKey: true, createdAt: true, player: { select: { name: true } } },
  });
  const updates: Record<string, PlayerUpdate> = {};
  for (const row of rows) {
    const kind = seedKind(row.seedKey);
    if (!kind || !row.playerId || !row.player) continue;
    updates[row.playerId] = { kind, text: playerUpdateLine(row.title, row.player.name), when: timeAgo(row.createdAt) };
  }
  return updates;
}

export async function getPlayer(playerId: string) {
  return prisma.player.findUnique({ where: { id: playerId } });
}

/**
 * A player's game log: all 18 weeks of the most recent season that has stat lines for him
 * (or the current season when none do) — opponents and byes from the NFL schedule, numbers
 * only for weeks with a line. Keeping last season up until the new one produces a week is
 * what ESPN does too. Simulated rows only show to admins (the fantasy preview); everyone
 * sees real ones.
 */
export async function getPlayerGameLog(playerId: string, position: string, team: string | null, includeSimulated: boolean): Promise<{ season: number; rows: GameLogRow[] }> {
  const where = { playerId, ...(includeSimulated ? {} : { simulated: false }) };
  const latest = await prisma.playerWeekStat.findFirst({ where, orderBy: { season: "desc" }, select: { season: true } });
  const season = latest?.season ?? seasonYearFor();
  const [stats, schedule] = await Promise.all([
    prisma.playerWeekStat.findMany({ where: { ...where, season }, orderBy: { week: "asc" } }),
    team ? prisma.nflGame.findMany({ where: { season }, select: { week: true, homeTeam: true, awayTeam: true, kickoff: true, isOver: true } }) : Promise.resolve([]),
  ]);
  const lines = new Map(stats.map((r) => [r.week, { line: statLineFromRow(r), simulated: r.simulated, source: r.source }]));
  return { season, rows: buildGameLog({ team, position, schedule, lines }) };
}
