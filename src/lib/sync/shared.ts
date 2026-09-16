// Helpers shared by the sync jobs. Deliberately free of `server-only` so the jobs can
// also run from the CLI (scripts/sync.ts) outside of Next.js.

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { PlayerSnapshot, SeedThread } from "@/lib/sync/seeds";
import { notifyNewThreads, threadEventSelect } from "@/lib/notifications/dispatch";

/** Who gets a homepage spot and news threads: skill positions only. */
export const TRACKED_POSITIONS = new Set(["QB", "RB", "WR", "TE"]);
/** Who a hosted fantasy league can draft: the above plus kickers and team defenses. */
export const POOL_POSITIONS = new Set(["QB", "RB", "WR", "TE", "K", "DEF"]);
/**
 * Sleeper gives defenses no search_rank. They get a synthetic block after every real
 * player, alphabetical by team, so they're orderable and draftable (and drafted last).
 */
export const DEF_RANK_BASE = 1000;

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

/**
 * Inserts seed threads, silently skipping any whose seedKey already exists, then fans the
 * genuinely new ones out to notification rules. Returns the number created.
 */
export async function insertSeeds(seeds: SeedThread[]): Promise<number> {
  if (seeds.length === 0) return 0;

  // De-dupe within the batch too — createMany's skipDuplicates only guards against rows
  // already in the table.
  const seen = new Set<string>();
  const data: Prisma.ThreadCreateManyInput[] = [];
  const teamsByKey = new Map<string, string[]>();
  for (const s of seeds) {
    if (seen.has(s.seedKey)) continue;
    seen.add(s.seedKey);
    if (s.teamIds?.length) teamsByKey.set(s.seedKey, [...new Set(s.teamIds)]);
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

  // Work out which keys are new *before* inserting so we can fetch exactly those rows
  // afterwards (createMany doesn't return them).
  const existing = await prisma.thread.findMany({
    where: { seedKey: { in: data.map((d) => d.seedKey!) } },
    select: { seedKey: true },
  });
  const known = new Set(existing.map((t) => t.seedKey));
  const fresh = data.filter((d) => !known.has(d.seedKey!));

  let created = 0;
  for (const batch of chunk(fresh, 200)) {
    const res = await prisma.thread.createMany({ data: batch, skipDuplicates: true });
    created += res.count;
  }

  if (created > 0) {
    // createMany can't write the tag rows; add the seed's player as the single player tag
    // and its teams (a team change names two) as the team tags.
    const insertedIds = await prisma.thread.findMany({ where: { seedKey: { in: fresh.map((d) => d.seedKey!) } }, select: { id: true, playerId: true, seedKey: true } });
    await prisma.threadPlayer.createMany({
      data: insertedIds.flatMap((t) => (t.playerId ? [{ threadId: t.id, playerId: t.playerId, order: 0 }] : [])),
      skipDuplicates: true,
    });
    const teamTags = insertedIds.flatMap((t) => (teamsByKey.get(t.seedKey!) ?? []).map((teamId, order) => ({ threadId: t.id, teamId, order })));
    if (teamTags.length > 0) {
      // Only teams the table knows — a code Sleeper uses that the static list doesn't
      // must not fail the whole batch.
      const known = new Set((await prisma.team.findMany({ where: { id: { in: [...new Set(teamTags.map((t) => t.teamId))] } }, select: { id: true } })).map((t) => t.id));
      await prisma.threadTeam.createMany({ data: teamTags.filter((t) => known.has(t.teamId)), skipDuplicates: true });
    }
    const inserted = await prisma.thread.findMany({
      where: { id: { in: insertedIds.map((t) => t.id) } },
      select: threadEventSelect,
    });
    await notifyNewThreads(inserted).catch((err) => {
      // Never let notification fan-out fail the sync itself.
      console.error("[seeds] notification fan-out failed", err);
    });
  }
  return created;
}

export type SnapshotRow = Prisma.PlayerGetPayload<{ select: typeof playerSnapshotSelect }>;

export function toSnapshot(row: SnapshotRow): PlayerSnapshot {
  return row;
}
