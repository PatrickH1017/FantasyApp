// Read-side queries for threads and comments.
import "server-only";

import { prisma } from "@/lib/prisma";
import type { Prisma, UserRole } from "@/generated/prisma/client";
import type { ThreadSort, TopWindow } from "@/lib/validation";
import { OFFICIAL_SEED_PREFIXES, seedKind, seedPrefixes, type SeedKind } from "@/lib/seed-kinds";
import { resolveRole } from "@/lib/auth";
import { bylineBadges } from "@/lib/badges";
import type { Role } from "@/lib/permissions";
import type { MentionRef } from "@/lib/mentions";

/** The viewer's own vote on a thread: +1, -1, or 0 when they haven't voted. */
export type ViewerVote = 1 | -1 | 0;

export type PlayerRef = { id: string; name: string; team: string | null; position: string; photoUrl: string | null };

/** A tagged NFL team, as a row shows it (DESIGN_NOTES §14). */
export type TeamRef = { id: string; name: string; nickname: string; logoUrl: string | null };

/** The community a post was made in (DESIGN_NOTES §11), as a row shows it. */
export type CommunityRef = { id: string; slug: string; name: string };

export const teamRefSelect = { id: true, name: true, nickname: true, logoUrl: true } satisfies Prisma.TeamSelect;

export type PostKind = "THREAD" | "MOMENT";

/** What a Moment shows instead of a title: its text, and the one embedded picture if any. */
export type MomentView = {
  body: string;
  mediaUrl: string | null;
};

export type ThreadSummary = {
  id: string;
  /** THREAD (title + long body) or MOMENT (short body, optional inline media) — DESIGN_NOTES §14. */
  kind: PostKind;
  /** The poster marked it a highlight (a play, a clip). */
  isHighlight: boolean;
  /** Present for Moments only — the body is the content, so lists need it. */
  moment: MomentView | null;
  /**
   * A Thread's body, for the preview under its title (DESIGN_NOTES §11). The full text,
   * not a server-side cut: rows clamp it to what fits (`line-clamp`), so "cut off at the
   * fold" is literal. Null for Moments (their body is `moment.body`). Worst case is ~250KB
   * of text on a 50-row page before compression — measured and accepted in the notes.
   */
  excerpt: string | null;
  /** The primary player (first tag); null for a general post. */
  playerId: string | null;
  player: PlayerRef | null;
  /** Every player the thread is about, primary first. Empty for a general post. */
  players: PlayerRef[];
  /** Every NFL team the thread is about, primary first. Usually empty; a team page's posts carry its team. */
  teams: TeamRef[];
  /** The accounts the body @-mentions (DESIGN_NOTES §11), with each one's current username for rendering. */
  mentions: MentionRef[];
  /** The surfaces staff pinned this to ("home", "player:<id>", "team:<id>" — src/lib/pins.ts). */
  staffPinKeys: string[];
  /** The community the post lives in, or null for a post made anywhere else. */
  community: CommunityRef | null;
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
  author: { id: string; username: string; role: AuthorRole; avatarUrl: string | null; badges: BadgeView[] } | null;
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
  author: { id: string; username: string; role: AuthorRole; avatarUrl: string | null; badges: BadgeView[] } | null;
  mentions: MentionRef[];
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
    teams: { orderBy: { order: "asc" as const }, select: { team: { select: teamRefSelect } } },
    mentions: { select: mentionSelect },
    staffPins: { select: { key: true } },
    community: { select: { id: true, slug: true, name: true } },
    kind: true,
    isHighlight: true,
    mediaUrl: true,
    // Every row carries its body: a Moment's is its content, a Thread's is the preview
    // under the title (`excerpt`). Clamped in the row, not cut here — DESIGN_NOTES §11.
    body: true,
    title: true,
    score: true,
    createdAt: true,
    isSystemSeeded: true,
    seedKey: true,
    sourceUrl: true,
    pinnedAt: true,
    author: { select: { id: true, username: true, role: true, email: true, emailVerifiedAt: true, displayBadge: true, avatarUrl: true, badges: { select: { badge: true, label: true } } } },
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

const mentionSelect = { userId: true, handle: true, user: { select: { username: true } } } satisfies Prisma.ThreadMentionSelect;

function toMentions(rows: { userId: string; handle: string; user: { username: string } }[]): MentionRef[] {
  return rows.map((m) => ({ userId: m.userId, handle: m.handle, username: m.user.username }));
}

export type ThreadRow = Prisma.ThreadGetPayload<{ select: ReturnType<typeof threadSelect> }>;

export function toSummary(row: ThreadRow): ThreadSummary {
  const v = row.votes[0]?.value;
  return {
    id: row.id,
    kind: row.kind,
    isHighlight: row.isHighlight,
    moment: row.kind === "MOMENT" ? { body: row.body, mediaUrl: row.mediaUrl } : null,
    excerpt: row.kind === "MOMENT" ? null : row.body.trim() || null,
    playerId: row.playerId,
    player: row.player,
    players: row.players.map((p) => p.player),
    teams: row.teams.map((t) => t.team),
    mentions: toMentions(row.mentions),
    staffPinKeys: row.staffPins.map((p) => p.key),
    community: row.community,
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
function toAuthor<T extends { id: string; username: string; role: UserRole; email: string | null; emailVerifiedAt: Date | null; displayBadge: string | null; avatarUrl: string | null; badges: BadgeView[] }>(
  author: T | null,
): ThreadSummary["author"] {
  if (!author) return null;
  return {
    id: author.id,
    username: author.username,
    role: resolveRole(author),
    avatarUrl: author.avatarUrl,
    badges: bylineBadges(author.badges, author.displayBadge),
  };
}

export function toPollView(poll: NonNullable<ThreadRow["poll"]>): PollView {
  const options = poll.options.map((o) => ({ id: o.id, label: o.label, playerId: o.playerId, votes: o._count.votes }));
  return { id: poll.id, total: options.reduce((a, o) => a + o.votes, 0), options, viewerOptionId: poll.votes[0]?.optionId ?? null };
}

export type PollVoters = {
  options: { id: string; label: string; voters: { id: string; username: string; avatarUrl: string | null }[] }[];
};

/**
 * The per-voter breakdown of a poll — a moderation/support tool, not a public view
 * (DESIGN_NOTES §11): the caller must have checked `canModerate()` first. Regular users
 * only ever see the aggregate in `PollView`.
 */
export async function getPollVoters(pollId: string): Promise<PollVoters | null> {
  const poll = await prisma.poll.findUnique({
    where: { id: pollId },
    select: {
      options: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          label: true,
          votes: { orderBy: { createdAt: "asc" }, select: { user: { select: { id: true, username: true, avatarUrl: true } } } },
        },
      },
    },
  });
  if (!poll) return null;
  return { options: poll.options.map((o) => ({ id: o.id, label: o.label, voters: o.votes.map((v) => v.user) })) };
}

export type ListThreadsOptions = {
  sort: ThreadSort;
  window: TopWindow;
  viewerId?: string | null;
  limit?: number;
  /** Which kind of post. Default THREAD — the player page's Moments tab asks for MOMENT. */
  kind?: PostKind;
};

export async function listThreadsForPlayer(
  playerId: string,
  { sort, window, viewerId = null, limit = 100, kind = "THREAD" }: ListThreadsOptions,
): Promise<ThreadSummary[]> {
  const windowMs = sort === "top" ? WINDOW_MS[window] : null;
  const rows = await prisma.thread.findMany({
    where: {
      kind,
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
    where: { isSystemSeeded: false, kind: "THREAD" },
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
      kind: "THREAD",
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

export type ListMomentsOptions = {
  sort: "recent" | "top";
  /** Only applies to "top". */
  window?: TopWindow;
  viewerId?: string | null;
  limit?: number;
  /** Narrow to one player's moments (their page's Moments tab). */
  playerId?: string;
  /** Narrow to one author's moments (a profile's Moments tab). */
  authorId?: string;
  /** Narrow to the people this user follows (the Moments feed's own Following list). */
  followedBy?: string;
};

/**
 * Every Moments list on the site — homepage feed, a player's Moments tab, a profile's
 * Moments tab — through one query, so they all share threadSelect/toSummary like threads
 * do. "Top" has no engagement threshold (unlike Top posts): Moments are young and short,
 * and an empty Top tab while Recent has content would read as broken.
 */
export async function listMoments({
  sort,
  window = "week",
  viewerId = null,
  limit = 20,
  playerId,
  authorId,
  followedBy,
}: ListMomentsOptions): Promise<ThreadSummary[]> {
  const windowMs = sort === "top" ? WINDOW_MS[window] : null;
  const rows = await prisma.thread.findMany({
    where: {
      kind: "MOMENT",
      ...(windowMs ? { createdAt: { gte: new Date(Date.now() - windowMs) } } : {}),
      ...(playerId ? { OR: [{ players: { some: { playerId } } }, { playerId }] } : {}),
      ...(authorId ? { authorId } : {}),
      ...(followedBy ? { author: { followers: { some: { followerId: followedBy } } } } : {}),
    },
    orderBy: sort === "top" ? [{ score: "desc" }, { createdAt: "desc" }] : [{ createdAt: "desc" }],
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
  teamId,
  kinds,
}: {
  viewerId?: string | null;
  limit?: number;
  /** Only one team's news: tagged with it (a team change tags both clubs) or about a player on it now. */
  teamId?: string;
  /** Only these kinds of update. Every official kind when left out. */
  kinds?: readonly SeedKind[];
} = {}): Promise<ThreadSummary[]> {
  const prefixes = kinds ? seedPrefixes(kinds) : OFFICIAL_SEED_PREFIXES;
  const rows = await prisma.thread.findMany({
    where: {
      isSystemSeeded: true,
      OR: prefixes.map((prefix) => ({ seedKey: { startsWith: prefix } })),
      ...(teamId ? { AND: [aboutTeam(teamId)] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: threadSelect(viewerId),
  });
  return rows.map(toSummary);
}

/**
 * "About this team": tagged with it, or tagged with a player who plays for it today. The
 * second half is what makes a team page lively on day one — every Mahomes thread is
 * Chiefs talk — and a player's Player.team moves with him, so old posts follow the player.
 */
export function aboutTeam(teamId: string): Prisma.ThreadWhereInput {
  return { OR: [{ teams: { some: { teamId } } }, { players: { some: { player: { team: teamId } } } }] };
}

/** A team page's discussion (DESIGN_NOTES §14): threads or moments about the team, sorted like a player page. */
export async function listThreadsForTeam(
  teamId: string,
  { sort, window, viewerId = null, limit = 50, kind = "THREAD" }: ListThreadsOptions,
): Promise<ThreadSummary[]> {
  const windowMs = sort === "top" ? WINDOW_MS[window] : null;
  const rows = await prisma.thread.findMany({
    where: {
      kind,
      // The seeded season thread is shown in its own place on the page, not in the feed. A
      // plain NOT would also drop every user post: in SQL, NOT (NULL LIKE ...) is NULL.
      AND: [aboutTeam(teamId), { OR: [{ seedKey: null }, { NOT: { seedKey: { startsWith: "team-season:" } } }] }],
      ...(windowMs ? { createdAt: { gte: new Date(Date.now() - windowMs) } } : {}),
    },
    orderBy: sort === "recent" ? [{ createdAt: "desc" }] : [{ score: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: threadSelect(viewerId),
  });
  return rows.map(toSummary);
}

/** A community's posts (DESIGN_NOTES §11) — threads or moments, sorted like a player page. */
export async function listThreadsForCommunity(
  communityId: string,
  { sort, window, viewerId = null, limit = 50, kind = "THREAD" }: ListThreadsOptions,
): Promise<ThreadSummary[]> {
  const windowMs = sort === "top" ? WINDOW_MS[window] : null;
  const rows = await prisma.thread.findMany({
    where: { kind, communityId, ...(windowMs ? { createdAt: { gte: new Date(Date.now() - windowMs) } } : {}) },
    orderBy: sort === "recent" ? [{ createdAt: "desc" }] : [{ score: "desc" }, { createdAt: "desc" }],
    take: limit,
    select: threadSelect(viewerId),
  });
  return rows.map(toSummary);
}

/** A team's seeded per-season threads, newest season first — the page's season timeline. */
export async function listTeamSeasonThreads(teamId: string, viewerId: string | null = null): Promise<(ThreadSummary & { year: number })[]> {
  const rows = await prisma.thread.findMany({
    where: { seedKey: { startsWith: `team-season:${teamId}:` } },
    orderBy: { createdAt: "desc" },
    select: threadSelect(viewerId),
  });
  return rows
    .map((row) => ({ ...toSummary(row), year: Number(row.seedKey!.split(":")[2]) }))
    .filter((t) => Number.isFinite(t.year))
    .sort((a, b) => b.year - a.year);
}

const commentSelect = (viewerId: string | null) =>
  ({
    id: true,
    body: true,
    createdAt: true,
    score: true,
    author: {
      select: { id: true, username: true, role: true, email: true, emailVerifiedAt: true, displayBadge: true, avatarUrl: true, badges: { select: { badge: true, label: true } } },
    },
    mentions: { select: mentionSelect },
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
    mentions: toMentions(row.mentions),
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
