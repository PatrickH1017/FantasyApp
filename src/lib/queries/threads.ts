// Read-side queries for threads and comments.
import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma, UserRole } from "@/generated/prisma/client";
import type { ThreadSort, TopWindow } from "@/lib/validation";
import { OFFICIAL_SEED_PREFIXES, seedKind, type SeedKind } from "@/lib/seed-kinds";
import { resolveRole } from "@/lib/auth";
import { bylineBadges } from "@/lib/badges";
import type { Role } from "@/lib/permissions";

/** The viewer's own vote on a thread: +1, -1, or 0 when they haven't voted. */
export type ViewerVote = 1 | -1 | 0;

export type PlayerRef = { id: string; name: string; team: string | null; position: string; photoUrl: string | null };

export type ThreadSummary = {
  id: string;
  /** The primary player (first tag); null for a general post. */
  playerId: string | null;
  player: PlayerRef | null;
  /** Every player the thread is about, primary first. Empty for a general post. */
  players: PlayerRef[];
  title: string;
  score: number;
  createdAt: Date;
  isSystemSeeded: boolean;
  /** For seeded threads: what kind of update it is (drives the flair). Null for user posts. */
  seedKind: SeedKind | null;
  sourceUrl: string | null;
  /** When the author pinned it to their profile. Null for everything else. */
  pinnedAt: Date | null;
  commentCount: number;
  author: { id: string; displayName: string; role: AuthorRole; avatarUrl: string | null; badges: BadgeView[] } | null;
  viewerVote: ViewerVote;
  /** The start/sit poll, when the thread has one. */
  poll: PollView | null;
};

export type PollView = {
  id: string;
  total: number;
  options: { id: string; label: string; playerId: string | null; votes: number }[];
  /** The option the viewer voted for, if any. */
  viewerOptionId: string | null;
};

export type BadgeView = { badge: string; label: string };

/**
 * The role a byline shows. ADMIN isn't stored — it's whoever's email matches ADMIN_EMAIL —
 * so it's resolved here, on the server, from an email that never leaves this file: the
 * select fetches it, toSummary maps it away, and only the resolved role is handed out.
 */
export type AuthorRole = Role;

export type CommentSort = "top" | "recent";

export type CommentView = {
  id: string;
  body: string;
  createdAt: Date;
  score: number;
  viewerVote: ViewerVote;
  /** Null once the account is deleted — the comment stays, the byline reads "deleted user". */
  author: { id: string; displayName: string; role: AuthorRole; avatarUrl: string | null; badges: BadgeView[] } | null;
  /** Replies to this comment, oldest first. Only top-level comments have any. */
  replies: CommentView[];
};

export type ThreadDetail = ThreadSummary & {
  body: string;
  /** Top-level comments, sorted and filtered as asked; replies hang off each one. */
  comments: CommentView[];
  /** Comments the window hid — so the page can say so instead of looking empty. */
  hiddenByWindow: number;
};

const WINDOW_MS: Record<TopWindow, number | null> = {
  day: 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
  all: null,
};

/** Shared select + mapper so every list of threads (player page, profile, feed) has the same shape. */
export function threadSelect(viewerId: string | null) {
  return {
    id: true,
    playerId: true,
    player: { select: { id: true, name: true, team: true, position: true, photoUrl: true } },
    players: { orderBy: { order: "asc" as const }, select: { player: { select: { id: true, name: true, team: true, position: true, photoUrl: true } } } },
    title: true,
    score: true,
    createdAt: true,
    isSystemSeeded: true,
    seedKey: true,
    sourceUrl: true,
    pinnedAt: true,
    author: { select: { id: true, displayName: true, role: true, email: true, displayBadge: true, avatarUrl: true, badges: { select: { badge: true, label: true } } } },
    _count: { select: { comments: true } },
    // Filtered relation: only the viewer's own vote row (0 or 1 rows).
    votes: viewerId
      ? { where: { userId: viewerId }, select: { value: true }, take: 1 }
      : { where: { userId: "" }, select: { value: true }, take: 0 },
    poll: {
      select: {
        id: true,
        options: { orderBy: { order: "asc" as const }, select: { id: true, label: true, playerId: true, _count: { select: { votes: true } } } },
        votes: viewerId ? { where: { userId: viewerId }, select: { optionId: true }, take: 1 } : { where: { userId: "" }, select: { optionId: true }, take: 0 },
      },
    },
  } satisfies Prisma.ThreadSelect;
}

export type ThreadRow = Prisma.ThreadGetPayload<{ select: ReturnType<typeof threadSelect> }>;

export function toSummary(row: ThreadRow): ThreadSummary {
  const v = row.votes[0]?.value;
  return {
    id: row.id,
    playerId: row.playerId,
    player: row.player,
    players: row.players.map((p) => p.player),
    title: row.title,
    score: row.score,
    createdAt: row.createdAt,
    isSystemSeeded: row.isSystemSeeded,
    seedKind: seedKind(row.seedKey),
    sourceUrl: row.sourceUrl,
    pinnedAt: row.pinnedAt,
    commentCount: row._count.comments,
    author: toAuthor(row.author),
    viewerVote: v === 1 || v === -1 ? v : 0,
    poll: row.poll ? toPollView(row.poll) : null,
  };
}

/** Byline shape: the resolved role, and no email past this point. */
function toAuthor<T extends { id: string; displayName: string; role: UserRole; email: string | null; displayBadge: string | null; avatarUrl: string | null; badges: BadgeView[] }>(
  author: T | null,
): ThreadSummary["author"] {
  if (!author) return null;
  return {
    id: author.id,
    displayName: author.displayName,
    role: resolveRole(author),
    avatarUrl: author.avatarUrl,
    badges: bylineBadges(author.badges, author.displayBadge),
  };
}

export function toPollView(poll: NonNullable<ThreadRow["poll"]>): PollView {
  const options = poll.options.map((o) => ({ id: o.id, label: o.label, playerId: o.playerId, votes: o._count.votes }));
  return { id: poll.id, total: options.reduce((a, o) => a + o.votes, 0), options, viewerOptionId: poll.votes[0]?.optionId ?? null };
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
      // Tags are the source of truth; the primary column is a belt-and-braces fallback for
      // any post written before tags existed on the build that wrote it.
      OR: [{ players: { some: { playerId } } }, { playerId }],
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

/** What people posted, newest first, across every player — the homepage "Recent" tab. Bot posts have their own tab. */
export async function listRecentThreads({ viewerId = null, limit = 20 }: { viewerId?: string | null; limit?: number } = {}): Promise<ThreadSummary[]> {
  const rows = await prisma.thread.findMany({
    where: { isSystemSeeded: false },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: threadSelect(viewerId),
  });
  return rows.map(toSummary);
}

/** A player's official updates (the bot's posts), newest first — the top of his card. */
export async function listPlayerNews(playerId: string, limit = 3): Promise<ThreadSummary[]> {
  const rows = await prisma.thread.findMany({
    // The official kinds only — the intro thread and trending blurbs aren't news.
    where: { players: { some: { playerId } }, isSystemSeeded: true, OR: OFFICIAL_SEED_PREFIXES.map((prefix) => ({ seedKey: { startsWith: prefix } })) },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: threadSelect(null),
  });
  return rows.map(toSummary);
}

/** Highest-scored threads across every player — the homepage "Top posts". */
export async function listTopThreads({
  window,
  viewerId = null,
  limit = 8,
}: {
  window: TopWindow;
  viewerId?: string | null;
  limit?: number;
}): Promise<ThreadSummary[]> {
  const windowMs = WINDOW_MS[window];
  const rows = await prisma.thread.findMany({
    where: {
      ...(windowMs ? { createdAt: { gte: new Date(Date.now() - windowMs) } } : {}),
      // A "top" list of zero-vote bot posts isn't interesting; require some engagement.
      OR: [{ score: { gt: 0 } }, { comments: { some: {} } }],
    },
    orderBy: [{ score: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: threadSelect(viewerId),
  });
  return rows.map(toSummary);
}

/**
 * Homepage "News & Injury": the seeded threads that report something that happened —
 * injury designations, clearances, team changes, headlines — newest first, no vote
 * threshold. The intro and "most added" seeds are left out on purpose (see seed-kinds.ts).
 */
export async function listRecentOfficialThreads({
  viewerId = null,
  limit = 8,
}: {
  viewerId?: string | null;
  limit?: number;
} = {}): Promise<ThreadSummary[]> {
  const rows = await prisma.thread.findMany({
    where: {
      isSystemSeeded: true,
      OR: OFFICIAL_SEED_PREFIXES.map((prefix) => ({ seedKey: { startsWith: prefix } })),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: threadSelect(viewerId),
  });
  return rows.map(toSummary);
}

const commentSelect = (viewerId: string | null) =>
  ({
    id: true,
    body: true,
    createdAt: true,
    score: true,
    author: {
      select: { id: true, displayName: true, role: true, email: true, displayBadge: true, avatarUrl: true, badges: { select: { badge: true, label: true } } },
    },
    // Filtered relation: the viewer's own vote row (0 or 1), same trick as threads.
    votes: viewerId
      ? { where: { userId: viewerId }, select: { value: true }, take: 1 }
      : { where: { userId: "" }, select: { value: true }, take: 0 },
  }) satisfies Prisma.CommentSelect;

type CommentRow = Prisma.CommentGetPayload<{ select: ReturnType<typeof commentSelect> }>;

function toComment(row: CommentRow, replies: CommentView[] = []): CommentView {
  const v = row.votes[0]?.value;
  return {
    id: row.id,
    body: row.body,
    createdAt: row.createdAt,
    score: row.score,
    viewerVote: v === 1 || v === -1 ? v : 0,
    author: toAuthor(row.author),
    replies,
  };
}

/**
 * One thread, with its comments sorted the way the reader asked.
 *
 * Sorting and the time window apply to **top-level comments only** — a reply is a
 * conversation with one person, not an entry in a ranking, so replies always sit in order
 * under their parent and come along whatever the window says. Filtering an old thread to
 * "the last day" can legitimately return nothing; `hiddenByWindow` is how the page says
 * that out loud instead of looking broken.
 */
export async function getThread(
  threadId: string,
  viewerId: string | null = null,
  opts: { sort?: CommentSort; window?: TopWindow } = {},
): Promise<ThreadDetail | null> {
  const sort = opts.sort ?? "top";
  const window = opts.window ?? "all";
  const ms = WINDOW_MS[window];
  const since = ms === null ? null : new Date(Date.now() - ms);

  const row = await prisma.thread.findUnique({
    where: { id: threadId },
    select: { ...threadSelect(viewerId), body: true },
  });
  if (!row) return null;

  const [tops, hiddenByWindow] = await Promise.all([
    prisma.comment.findMany({
      where: { threadId, parentId: null, ...(since ? { createdAt: { gte: since } } : {}) },
      orderBy: sort === "top" ? [{ score: "desc" }, { createdAt: "asc" }] : [{ createdAt: "desc" }],
      select: commentSelect(viewerId),
    }),
    since ? prisma.comment.count({ where: { threadId, parentId: null, createdAt: { lt: since } } }) : Promise.resolve(0),
  ]);

  const replies = tops.length
    ? await prisma.comment.findMany({
        where: { parentId: { in: tops.map((c) => c.id) } },
        orderBy: { createdAt: "asc" },
        select: { ...commentSelect(viewerId), parentId: true },
      })
    : [];
  const repliesByParent = new Map<string, CommentView[]>();
  for (const reply of replies) {
    const list = repliesByParent.get(reply.parentId!) ?? [];
    list.push(toComment(reply));
    repliesByParent.set(reply.parentId!, list);
  }

  return {
    ...toSummary(row),
    body: row.body,
    comments: tops.map((c) => toComment(c, repliesByParent.get(c.id) ?? [])),
    hiddenByWindow,
  };
}
