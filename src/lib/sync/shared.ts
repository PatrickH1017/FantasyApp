// Helpers shared by the sync jobs. Deliberately free of `server-only` so the jobs can
// also run from the CLI (scripts/sync.ts) outside of Next.js.

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { PlayerSnapshot, SeedThread } from "@/lib/sync/seeds";

export const TRACKED_POSITIONS = new Set(["QB", "RB", "WR", "TE"]);

export const playerSnapshotSelect = {
  id: true,
  name: true,
  team: true,
  position: true,
  injuryStatus: true,
  injuryBodyPart: true,
  injuryNotes: true,
  newsUpdatedAt: true,
  depthChartOrder: true,
} satisfies Prisma.PlayerSelect;

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Inserts seed threads, silently skipping any whose seedKey already exists. Returns the number created. */
export async function insertSeeds(seeds: SeedThread[]): Promise<number> {
  if (seeds.length === 0) return 0;

  // De-dupe within the batch too — createMany's skipDuplicates only guards against rows
  // already in the table.
  const seen = new Set<string>();
  const data: Prisma.ThreadCreateManyInput[] = [];
  for (const s of seeds) {
    if (seen.has(s.seedKey)) continue;
    seen.add(s.seedKey);
    data.push({
      playerId: s.playerId,
      seedKey: s.seedKey,
      title: s.title,
      body: s.body,
      sourceUrl: s.sourceUrl ?? null,
      isSystemSeeded: true,
      ...(s.createdAt ? { createdAt: s.createdAt } : {}),
    });
  }

  let created = 0;
  for (const batch of chunk(data, 200)) {
    const res = await prisma.thread.createMany({ data: batch, skipDuplicates: true });
    created += res.count;
  }
  return created;
}

export type SnapshotRow = Prisma.PlayerGetPayload<{ select: typeof playerSnapshotSelect }>;

export function toSnapshot(row: SnapshotRow): PlayerSnapshot {
  return row;
}
