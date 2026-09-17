// Read-side queries for communities (DESIGN_NOTES §11): the directory, one community's
// page, and a viewer's memberships. Popularity is activity plus members — the same idea as
// player trending, over community rows.
import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

export const communitySelect = {
  id: true,
  slug: true,
  name: true,
  description: true,
  createdAt: true,
  creator: { select: { id: true, username: true } },
  _count: { select: { members: true, threads: true } },
} satisfies Prisma.CommunitySelect;

type Row = Prisma.CommunityGetPayload<{ select: typeof communitySelect }>;

export type CommunitySummary = {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  createdAt: Date;
  creator: { id: string; username: string } | null;
  memberCount: number;
  threadCount: number;
  /** Posts in the last week — the activity half of "popular". */
  recentThreads: number;
  /** Whether the viewer has joined. Always false when signed out. */
  viewerJoined: boolean;
};

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

async function decorate(rows: Row[], viewerId: string | null): Promise<CommunitySummary[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.id);
  const [recent, joined] = await Promise.all([
    prisma.thread.groupBy({ by: ["communityId"], where: { communityId: { in: ids }, createdAt: { gte: new Date(Date.now() - WEEK_MS) } }, _count: { _all: true } }),
    viewerId ? prisma.communityMember.findMany({ where: { userId: viewerId, communityId: { in: ids } }, select: { communityId: true } }) : Promise.resolve([]),
  ]);
  const recentById = new Map(recent.map((r) => [r.communityId, r._count._all]));
  const joinedIds = new Set(joined.map((j) => j.communityId));
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    createdAt: r.createdAt,
    creator: r.creator,
    memberCount: r._count.members,
    threadCount: r._count.threads,
    recentThreads: recentById.get(r.id) ?? 0,
    viewerJoined: joinedIds.has(r.id),
  }));
}

/** Activity first (posts this week), then members, then name — what "Popular communities" shows. */
function byPopularity(a: CommunitySummary, b: CommunitySummary): number {
  return b.recentThreads - a.recentThreads || b.memberCount - a.memberCount || a.name.localeCompare(b.name);
}

/** The directory: every community (or the ones matching `q`), most popular first. */
export async function listCommunities(opts: { q?: string; viewerId?: string | null; limit?: number } = {}): Promise<CommunitySummary[]> {
  const q = opts.q?.trim();
  const rows = await prisma.community.findMany({
    where: q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { description: { contains: q, mode: "insensitive" } }] } : undefined,
    take: opts.limit ?? 200,
    select: communitySelect,
  });
  return (await decorate(rows, opts.viewerId ?? null)).sort(byPopularity);
}

/** The most popular few — the rail panel and the directory's top strip. */
export async function listPopularCommunities(viewerId: string | null = null, limit = 8): Promise<CommunitySummary[]> {
  return (await listCommunities({ viewerId, limit: 200 })).slice(0, limit);
}

/** The communities a person has joined, newest join first. */
export async function listMyCommunities(userId: string): Promise<CommunitySummary[]> {
  const rows = await prisma.communityMember.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { community: { select: communitySelect } } });
  return decorate(
    rows.map((r) => r.community),
    userId,
  );
}

export async function getCommunity(slug: string, viewerId: string | null = null): Promise<CommunitySummary | null> {
  const row = await prisma.community.findUnique({ where: { slug }, select: communitySelect });
  if (!row) return null;
  return (await decorate([row], viewerId))[0] ?? null;
}
