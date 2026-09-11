// Read-side queries for threads and comments.
import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { ThreadSort, TopWindow } from "@/lib/validation";

/** The viewer's own vote on a thread: +1, -1, or 0 when they haven't voted. */
export type ViewerVote = 1 | -1 | 0;

export type ThreadSummary = {
  id: string;
  playerId: string;
  title: string;
  score: number;
  createdAt: Date;
  isSystemSeeded: boolean;
  sourceUrl: string | null;
  commentCount: number;
  author: { id: string; displayName: string } | null;
  viewerVote: ViewerVote;
};

export type CommentView = {
  id: string;
  body: string;
  createdAt: Date;
  author: { id: string; displayName: string };
};

export type ThreadDetail = ThreadSummary & {
  body: string;
  player: { id: string; name: string; team: string | null; position: string };
  comments: CommentView[];
};

const WINDOW_MS: Record<TopWindow, number | null> = {
  day: 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
  all: null,
};

function threadSelect(viewerId: string | null) {
  return {
    id: true,
    playerId: true,
    title: true,
    score: true,
    createdAt: true,
    isSystemSeeded: true,
    sourceUrl: true,
    author: { select: { id: true, displayName: true } },
    _count: { select: { comments: true } },
    // Filtered relation: only the viewer's own vote row (0 or 1 rows).
    votes: viewerId
      ? { where: { userId: viewerId }, select: { value: true }, take: 1 }
      : { where: { userId: "" }, select: { value: true }, take: 0 },
  } satisfies Prisma.ThreadSelect;
}

type ThreadRow = Prisma.ThreadGetPayload<{ select: ReturnType<typeof threadSelect> }>;

function toSummary(row: ThreadRow): ThreadSummary {
  const v = row.votes[0]?.value;
  return {
    id: row.id,
    playerId: row.playerId,
    title: row.title,
    score: row.score,
    createdAt: row.createdAt,
    isSystemSeeded: row.isSystemSeeded,
    sourceUrl: row.sourceUrl,
    commentCount: row._count.comments,
    author: row.author,
    viewerVote: v === 1 || v === -1 ? v : 0,
  };
}

export type ListThreadsOptions = {
  sort: ThreadSort;
  window: TopWindow;
  viewerId?: string | null;
  limit?: number;
};

export async function listThreadsForPlayer(
  playerId: string,
  { sort, window, viewerId = null, limit = 100 }: ListThreadsOptions,
): Promise<ThreadSummary[]> {
  const windowMs = sort === "top" ? WINDOW_MS[window] : null;
  const rows = await prisma.thread.findMany({
    where: {
      playerId,
      ...(windowMs ? { createdAt: { gte: new Date(Date.now() - windowMs) } } : {}),
    },
    orderBy:
      sort === "recent"
        ? [{ createdAt: "desc" }]
        : [{ score: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: threadSelect(viewerId),
  });
  return rows.map(toSummary);
}

export async function getThread(
  threadId: string,
  viewerId: string | null = null,
): Promise<ThreadDetail | null> {
  const row = await prisma.thread.findUnique({
    where: { id: threadId },
    select: {
      ...threadSelect(viewerId),
      body: true,
      player: { select: { id: true, name: true, team: true, position: true } },
      comments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          body: true,
          createdAt: true,
          author: { select: { id: true, displayName: true } },
        },
      },
    },
  });
  if (!row) return null;
  return {
    ...toSummary(row),
    body: row.body,
    player: row.player,
    comments: row.comments,
  };
}
