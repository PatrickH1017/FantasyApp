// Read-side queries for players. Pages and the JSON API both go through here so the
// shapes stay identical for the web app and a future mobile client.
import "server-only";

import { prisma } from "@/lib/prisma";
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
  const q = opts.q?.trim();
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

export async function getPlayer(playerId: string) {
  return prisma.player.findUnique({ where: { id: playerId } });
}
