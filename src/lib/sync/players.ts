// Daily job: pull the Sleeper player dump, decide which players WaiverTag tracks, upsert
// them, and turn injury/team changes into seed threads.
//
// Who gets tracked: the top TRACKED_PLAYER_LIMIT skill-position players by Sleeper's
// search_rank (a good proxy for "who fantasy managers care about"), plus anyone currently
// on Sleeper's most-added list. Everyone else keeps their row and page but is hidden
// from the homepage list (isTracked = false). Below the tracked set sits the fantasy draft
// pool: the next DRAFT_POOL_LIMIT players by rank (kickers included) plus all 32 team
// defenses — the same dump, so no extra source.

import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import {
  fetchAllPlayers,
  fetchTrending,
  normalizeSearchRank,
  sleeperPhotoUrl,
  sleeperTeamLogoUrl,
  type SleeperPlayer,
} from "@/lib/sleeper";
import {
  buildInjurySeeds,
  buildIntroSeed,
  buildTeamChangeSeed,
  type PlayerSnapshot,
  type SeedThread,
} from "@/lib/sync/seeds";
import {
  DEF_RANK_BASE,
  POOL_POSITIONS,
  TRACKED_POSITIONS,
  chunk,
  insertSeeds,
  playerSnapshotSelect,
  toSnapshot,
} from "@/lib/sync/shared";
import { syncTeams } from "@/lib/sync/teams";

export type SyncPlayersResult = {
  fetched: number;
  tracked: number;
  upserted: number;
  /** Draft-pool rows written (untracked, draftable). */
  pooled: number;
  untracked: number;
  seeded: number;
  durationMs: number;
};

function isCandidate(p: SleeperPlayer): boolean {
  return Boolean(p.position && TRACKED_POSITIONS.has(p.position) && p.full_name && p.team);
}

/** Draftable but not tracked: kickers on a roster, and every team defense. */
function isPoolOnly(p: SleeperPlayer): boolean {
  if (!p.position || !POOL_POSITIONS.has(p.position) || TRACKED_POSITIONS.has(p.position) || !p.team) return false;
  return p.position === "DEF" ? Boolean(p.active) : Boolean(p.full_name && p.active);
}

function nameOf(p: SleeperPlayer): string {
  return p.full_name ?? [p.first_name, p.last_name].filter(Boolean).join(" ") ?? p.player_id;
}

function snapshotFromSleeper(p: SleeperPlayer): PlayerSnapshot {
  return {
    id: p.player_id,
    name: nameOf(p),
    team: p.team,
    position: p.position!,
    injuryStatus: p.injury_status || null,
    injuryBodyPart: p.injury_body_part || null,
    injuryNotes: p.injury_notes || null,
    newsUpdatedAt: p.news_updated ? new Date(p.news_updated) : null,
    depthChartOrder: p.depth_chart_order ?? null,
  };
}

function toPlayerRow(
  p: SleeperPlayer,
  trendingAdds: number | null,
  now: Date,
  isTracked = true,
  rankOverride: number | null = null,
): Prisma.PlayerUncheckedCreateInput {
  const snap = snapshotFromSleeper(p);
  const isDefense = p.position === "DEF";
  return {
    id: snap.id,
    name: snap.name,
    searchName: p.search_full_name ?? null,
    team: snap.team,
    position: snap.position,
    number: p.number ?? null,
    age: p.age ?? null,
    yearsExp: p.years_exp ?? null,
    depthChartOrder: snap.depthChartOrder,
    searchRank: rankOverride ?? normalizeSearchRank(p.search_rank),
    espnId: p.espn_id != null ? String(p.espn_id) : null,
    sportsDataId: p.fantasy_data_id ?? null,
    status: p.status ?? null,
    injuryStatus: snap.injuryStatus,
    injuryBodyPart: snap.injuryBodyPart,
    injuryNotes: snap.injuryNotes,
    newsUpdatedAt: snap.newsUpdatedAt,
    photoUrl: isDefense && p.team ? sleeperTeamLogoUrl(p.team) : sleeperPhotoUrl(snap.id),
    isTracked,
    trendingAdds,
    trendingUpdatedAt: trendingAdds != null ? now : undefined,
    lastSyncedAt: now,
  };
}

export async function syncPlayers(now: Date = new Date()): Promise<SyncPlayersResult> {
  const started = Date.now();

  // Teams first: the team-change seeds below tag Team rows, and a fresh database has none
  // until this runs. Static data, so it's a handful of no-op upserts on every later day.
  await syncTeams();

  const [all, trendingAdds] = await Promise.all([
    fetchAllPlayers(),
    // Trending is a nice-to-have for the tracked set; don't fail the whole sync on it.
    fetchTrending("add", 24, 25).catch(() => []),
  ]);

  // 1. Decide the tracked set.
  const ranked = Object.values(all)
    .filter(isCandidate)
    .map((p) => ({ p, rank: normalizeSearchRank(p.search_rank) }))
    .filter((r): r is { p: SleeperPlayer; rank: number } => r.rank !== null)
    .sort((a, b) => a.rank - b.rank);

  const trackedIds = new Set(ranked.slice(0, env.trackedPlayerLimit).map((r) => r.p.player_id));
  const addsById = new Map<string, number>();
  for (const t of trendingAdds) {
    const p = all[t.player_id];
    if (p && isCandidate(p)) {
      trackedIds.add(p.player_id);
      addsById.set(p.player_id, t.count);
    }
  }
  const tracked = [...trackedIds].map((id) => all[id]);

  // 2. Load what we already know, so changes can be turned into seed threads.
  const existing = await prisma.player.findMany({
    where: { id: { in: [...trackedIds] } },
    select: playerSnapshotSelect,
  });
  const prevById = new Map(existing.map((row) => [row.id, toSnapshot(row)]));

  const seeds: SeedThread[] = [];
  for (const p of tracked) {
    const prev = prevById.get(p.player_id) ?? null;
    const next = snapshotFromSleeper(p);
    seeds.push(...buildInjurySeeds(prev, next, now));
    const teamSeed = buildTeamChangeSeed(prev, next, now);
    if (teamSeed) seeds.push(teamSeed);
  }

  // 3. Upsert tracked players in batched transactions (one round trip per batch).
  let upserted = 0;
  for (const batch of chunk(tracked, 50)) {
    await prisma.$transaction(
      batch.map((p) => {
        const data = toPlayerRow(p, addsById.get(p.player_id) ?? null, now);
        return prisma.player.upsert({ where: { id: data.id }, create: data, update: data });
      }),
    );
    upserted += batch.length;
  }

  // 3b. The fantasy draft pool: the next tier by rank (skill positions and kickers
  //     together), stored but untracked — no homepage spot, no seed threads — plus every
  //     team defense with a synthetic rank. Keeps drafts from running out of players.
  const poolRanked = Object.values(all)
    .filter((p) => isCandidate(p) || isPoolOnly(p))
    .filter((p) => p.position !== "DEF")
    .map((p) => ({ p, rank: normalizeSearchRank(p.search_rank) }))
    .filter((r): r is { p: SleeperPlayer; rank: number } => r.rank !== null)
    .sort((a, b) => a.rank - b.rank)
    .slice(0, env.draftPoolLimit)
    .map((r) => ({ p: r.p, rank: null as number | null }))
    .filter((r) => !trackedIds.has(r.p.player_id));
  const defenses = Object.values(all)
    .filter((p) => p.position === "DEF" && isPoolOnly(p))
    .sort((a, b) => a.team!.localeCompare(b.team!))
    .map((p, i) => ({ p, rank: DEF_RANK_BASE + i + 1 }));
  const pool = [...poolRanked, ...defenses];
  let pooled = 0;
  for (const batch of chunk(pool, 50)) {
    await prisma.$transaction(
      batch.map(({ p, rank }) => {
        const data = toPlayerRow(p, null, now, false, rank);
        return prisma.player.upsert({ where: { id: data.id }, create: data, update: data });
      }),
    );
    pooled += batch.length;
  }

  // 4. Hide everyone else from the homepage list (rows and pages are kept).
  const { count: untracked } = await prisma.player.updateMany({
    where: { id: { notIn: [...trackedIds] }, isTracked: true },
    data: { isTracked: false },
  });

  // 5. Give brand-new pages a starter thread so nothing looks dead.
  if (env.seedIntroThreads) {
    const withThreads = await prisma.thread.groupBy({
      by: ["playerId"],
      where: { playerId: { in: [...trackedIds] } },
    });
    const hasThreads = new Set(withThreads.map((g) => g.playerId));
    for (const p of tracked) {
      if (!hasThreads.has(p.player_id)) seeds.push(buildIntroSeed(snapshotFromSleeper(p)));
    }
  }

  const seeded = await insertSeeds(seeds);

  return {
    fetched: Object.keys(all).length,
    tracked: tracked.length,
    upserted,
    pooled,
    untracked,
    seeded,
    durationMs: Date.now() - started,
  };
}
