// Hourly job: refresh Sleeper's most-added / most-dropped counts on tracked players and
// post a "most added" thread for the top few (once per player per UTC day).

import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { fetchTrending } from "@/lib/sleeper";
import { buildTrendingSeed } from "@/lib/sync/seeds";
import { insertSeeds, playerSnapshotSelect, toSnapshot } from "@/lib/sync/shared";

export type SyncTrendingResult = {
  adds: number;
  drops: number;
  seeded: number;
  durationMs: number;
};

export async function syncTrending(now: Date = new Date()): Promise<SyncTrendingResult> {
  const started = Date.now();

  const [adds, drops] = await Promise.all([
    fetchTrending("add", 24, 25),
    fetchTrending("drop", 24, 25),
  ]);

  await prisma.$transaction([
    // Clear last hour's snapshot first so players that stopped trending drop off.
    prisma.player.updateMany({
      where: { OR: [{ trendingAdds: { not: null } }, { trendingDrops: { not: null } }] },
      data: { trendingAdds: null, trendingDrops: null, trendingUpdatedAt: now },
    }),
    // updateMany (not update) because a trending player may not be in our table at all.
    ...adds.map((t) =>
      prisma.player.updateMany({
        where: { id: t.player_id },
        data: { trendingAdds: t.count, trendingUpdatedAt: now },
      }),
    ),
    ...drops.map((t) =>
      prisma.player.updateMany({
        where: { id: t.player_id },
        data: { trendingDrops: t.count, trendingUpdatedAt: now },
      }),
    ),
  ]);

  const top = adds.slice(0, env.trendingSeedCount);
  const players = await prisma.player.findMany({
    where: { id: { in: top.map((t) => t.player_id) }, isTracked: true },
    select: playerSnapshotSelect,
  });
  const byId = new Map(players.map((p) => [p.id, toSnapshot(p)]));

  const seeds = top.flatMap((t, i) => {
    const p = byId.get(t.player_id);
    return p ? [buildTrendingSeed(p, i + 1, t.count, now)] : [];
  });
  const seeded = await insertSeeds(seeds);

  return { adds: adds.length, drops: drops.length, seeded, durationMs: Date.now() - started };
}
