// Creating threads and comments, shared by the website's Server Actions and /api/v1.
// These take an already-authenticated user: callers do `getCurrentUser()` themselves
// (never export these from a "use server" file — a client could pass any user it likes).
import "server-only";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { ContentFlagKind } from "@/generated/prisma/client";
import { recordFlag, type FlagPayload } from "@/lib/moderation/flags";
import { BLOCKED_MESSAGE, screenFields } from "@/lib/moderation/language";
import { notifyMentions, notifyNewThreads, notifyThreadThreshold, threadEventSelect } from "@/lib/notifications/dispatch";
import { extractMentionHandles, MENTION_MAX } from "@/lib/mentions";
import { threadPath } from "@/lib/thread-path";
import { normalizeMediaUrl } from "@/lib/media";
import { commentInputSchema, firstIssueMessage, MAX_PINNED_THREADS, momentInputSchema, momentTitle, threadInputSchema, toUsernameKey } from "@/lib/validation";

/**
 * The accounts a body @-mentions, resolved now — by username key, so "@Fantasy_Mike"
 * finds "Fantasy Mike" — and capped at MENTION_MAX (DESIGN_NOTES §11). Unknown handles
 * are simply left as text. Returns rows ready for a `mentions: { create }`.
 */
async function resolveMentions(body: string): Promise<{ userId: string; handle: string }[]> {
  const handles = extractMentionHandles(body).slice(0, MENTION_MAX);
  if (handles.length === 0) return [];
  const keys = handles.map(toUsernameKey);
  const users = await prisma.user.findMany({ where: { usernameKey: { in: keys }, bannedAt: null }, select: { id: true, usernameKey: true } });
  const byKey = new Map(users.map((u) => [u.usernameKey, u.id]));
  return handles.flatMap((handle) => {
    const userId = byKey.get(toUsernameKey(handle));
    return userId ? [{ userId, handle }] : [];
  });
}

/** Minimum gaps between two posts from the same user. Cheap spam brakes, not real rate limiting. */
const THREAD_COOLDOWN_MS = 20_000;
/** Moments are meant to be fired off during a game; the brake is lighter than a thread's. */
const MOMENT_COOLDOWN_MS = 8_000;
/** Enough for a start/sit poll with a few names; more than that is a list, not a post. */
export const MAX_THREAD_PLAYERS = 6;
/** A trade rumour names two clubs; a post about more than that is about the league. */
export const MAX_THREAD_TEAMS = 3;
const COMMENT_COOLDOWN_MS = 5_000;

export type CreateThreadResult =
  | { ok: true; threadId: string; playerId: string | null; path: string }
  | { ok: false; error: string };

/**
 * A new post. `playerIds` are the players it's about, primary first — none for a general
 * post; players named in a poll are tagged too, so a start/sit poll shows up on both
 * players' pages. `teamIds` are the NFL teams it's about (DESIGN_NOTES §14), primary
 * first — a team page fixes its own team there.
 */
export async function createThreadFor(
  user: SessionUser,
  playerIds: string[],
  input: { title: unknown; body: unknown; poll?: unknown; isHighlight?: unknown; teamIds?: string[]; communityId?: string | null },
): Promise<CreateThreadResult> {
  const parsed = threadInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };

  const teamTags = await resolveTeamTags(input.teamIds ?? []);
  if (!teamTags.ok) return teamTags;
  const community = await resolveCommunity(input.communityId);
  if (!community.ok) return community;

  const wanted = [...new Set([...playerIds, ...(parsed.data.poll?.options.flatMap((o) => (o.playerId ? [o.playerId] : [])) ?? [])])];
  if (wanted.length > MAX_THREAD_PLAYERS) return { ok: false, error: `A post can be about at most ${MAX_THREAD_PLAYERS} players.` };
  const found = new Set((await prisma.player.findMany({ where: { id: { in: wanted } }, select: { id: true } })).map((p) => p.id));
  const tags = wanted.filter((id) => found.has(id));
  if (tags.length !== wanted.length) return { ok: false, error: "One of those players no longer exists." };
  const playerId = tags[0] ?? null;

  const recent = await prisma.thread.findFirst({
    where: { authorId: user.id, createdAt: { gte: new Date(Date.now() - THREAD_COOLDOWN_MS) } },
    select: { id: true },
  });
  if (recent) return { ok: false, error: "Slow down — you just posted a thread." };

  // A slur or a threat stops here; ordinary language and trash talk never reach this branch
  // at all. Anything milder that still matters is recorded after the post exists, below.
  const screening = screenFields(parsed.data.title, parsed.data.body);
  if (screening.action === "block") {
    await recordFlag({
      kind: ContentFlagKind.THREAD,
      screening,
      text: `${parsed.data.title}

${parsed.data.body}`,
      authorId: user.id,
      payload: { kind: "THREAD", title: parsed.data.title, body: parsed.data.body, playerIds: tags },
    }).catch((err) => console.error("[threads] flag failed", err));
    return { ok: false, error: BLOCKED_MESSAGE };
  }

  const poll = parsed.data.poll;
  const mentions = await resolveMentions(parsed.data.body);
  const thread = await prisma.thread.create({
    data: {
      playerId,
      authorId: user.id,
      title: parsed.data.title,
      body: parsed.data.body,
      isHighlight: input.isHighlight === true,
      players: { create: tags.map((id, order) => ({ playerId: id, order })) },
      teams: { create: teamTags.ids.map((id, order) => ({ teamId: id, order })) },
      mentions: { create: mentions },
      communityId: community.id,
      ...(poll
        ? { poll: { create: { options: { create: poll.options.map((o, order) => ({ playerId: o.playerId ?? null, label: o.label, order })) } } } }
        : {}),
    },
    select: threadEventSelect,
  });
  await notifyNewThreads([thread]).catch((err) => console.error("[threads] notify failed", err));
  await notifyMentions({ userIds: mentions.map((m) => m.userId), authorId: user.id, authorName: user.username, thread, excerpt: parsed.data.title }).catch((err) =>
    console.error("[threads] mention notify failed", err),
  );
  // Posted either way — the moderator decides what, if anything, happens next.
  await recordFlag({
    kind: ContentFlagKind.THREAD,
    screening,
    text: `${parsed.data.title}

${parsed.data.body}`,
    authorId: user.id,
    targetId: thread.id,
    path: threadPath(thread),
  }).catch((err) => console.error("[threads] flag failed", err));

  for (const id of tags) revalidatePath(`/players/${id}`);
  for (const id of teamTags.ids) revalidatePath(`/teams/${id}`);
  if (community.slug) revalidatePath(`/c/${community.slug}`);
  revalidatePath("/");
  return { ok: true, threadId: thread.id, playerId, path: threadPath(thread) };
}

/** The community a post is being made in, checked against the table (DESIGN_NOTES §11). */
async function resolveCommunity(communityId: string | null | undefined): Promise<{ ok: true; id: string | null; slug: string | null } | { ok: false; error: string }> {
  if (!communityId) return { ok: true, id: null, slug: null };
  const found = await prisma.community.findUnique({ where: { id: communityId }, select: { id: true, slug: true } });
  if (!found) return { ok: false, error: "That community no longer exists." };
  return { ok: true, id: found.id, slug: found.slug };
}

/** The team tags a post asked for, checked against the table (the client sends codes). */
async function resolveTeamTags(teamIds: string[]): Promise<{ ok: true; ids: string[] } | { ok: false; error: string }> {
  const wanted = [...new Set(teamIds.map((id) => id.trim().toUpperCase()).filter(Boolean))];
  if (wanted.length === 0) return { ok: true, ids: [] };
  if (wanted.length > MAX_THREAD_TEAMS) return { ok: false, error: `A post can be about at most ${MAX_THREAD_TEAMS} teams.` };
  const found = new Set((await prisma.team.findMany({ where: { id: { in: wanted } }, select: { id: true } })).map((t) => t.id));
  if (wanted.some((id) => !found.has(id))) return { ok: false, error: "One of those teams isn't known." };
  return { ok: true, ids: wanted };
}

/**
 * A Moment — the Twitter-shaped post (DESIGN_NOTES §14). Stored as a Thread with
 * kind = MOMENT: same votes, comments, tags and moderation. No title in the UI; the first
 * line of the body is stored as the title so search/notifications/<title> still work. The
 * media link is normalized against the allowlist here — a link that isn't embeddable is
 * refused rather than silently dropped, so the poster knows why it didn't show.
 */
export async function createMomentFor(
  user: SessionUser,
  playerIds: string[],
  input: { body: unknown; mediaUrl?: unknown; isHighlight?: unknown; teamIds?: string[]; communityId?: string | null },
): Promise<CreateThreadResult> {
  const parsed = momentInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };

  const teamTags = await resolveTeamTags(input.teamIds ?? []);
  if (!teamTags.ok) return teamTags;
  const community = await resolveCommunity(input.communityId);
  if (!community.ok) return community;

  let mediaUrl: string | null = null;
  if (parsed.data.mediaUrl) {
    mediaUrl = normalizeMediaUrl(parsed.data.mediaUrl);
    if (!mediaUrl) return { ok: false, error: "That link can't be embedded — use a direct GIF/image link from Giphy, Tenor, Imgur, Reddit or X." };
  }

  const wanted = [...new Set(playerIds)];
  if (wanted.length > MAX_THREAD_PLAYERS) return { ok: false, error: `A moment can be about at most ${MAX_THREAD_PLAYERS} players.` };
  const found = new Set((await prisma.player.findMany({ where: { id: { in: wanted } }, select: { id: true } })).map((p) => p.id));
  const tags = wanted.filter((id) => found.has(id));
  if (tags.length !== wanted.length) return { ok: false, error: "One of those players no longer exists." };
  const playerId = tags[0] ?? null;

  const recent = await prisma.thread.findFirst({
    where: { authorId: user.id, kind: "MOMENT", createdAt: { gte: new Date(Date.now() - MOMENT_COOLDOWN_MS) } },
    select: { id: true },
  });
  if (recent) return { ok: false, error: "Slow down — give it a few seconds between moments." };

  const title = momentTitle(parsed.data.body);
  const screening = screenFields(parsed.data.body);
  if (screening.action === "block") {
    await recordFlag({
      kind: ContentFlagKind.THREAD,
      screening,
      text: parsed.data.body,
      authorId: user.id,
      payload: { kind: "THREAD", title, body: parsed.data.body, playerIds: tags },
    }).catch((err) => console.error("[moments] flag failed", err));
    return { ok: false, error: BLOCKED_MESSAGE };
  }

  const mentions = await resolveMentions(parsed.data.body);
  const thread = await prisma.thread.create({
    data: {
      kind: "MOMENT",
      playerId,
      authorId: user.id,
      title,
      body: parsed.data.body,
      mediaUrl,
      isHighlight: parsed.data.isHighlight === true,
      players: { create: tags.map((id, order) => ({ playerId: id, order })) },
      teams: { create: teamTags.ids.map((id, order) => ({ teamId: id, order })) },
      mentions: { create: mentions },
      communityId: community.id,
    },
    select: threadEventSelect,
  });
  await notifyNewThreads([thread]).catch((err) => console.error("[moments] notify failed", err));
  await notifyMentions({ userIds: mentions.map((m) => m.userId), authorId: user.id, authorName: user.username, thread, excerpt: parsed.data.body }).catch((err) =>
    console.error("[moments] mention notify failed", err),
  );
  await recordFlag({
    kind: ContentFlagKind.THREAD,
    screening,
    text: parsed.data.body,
    authorId: user.id,
    targetId: thread.id,
    path: threadPath(thread),
  }).catch((err) => console.error("[moments] flag failed", err));

  for (const id of tags) revalidatePath(`/players/${id}`);
  for (const id of teamTags.ids) revalidatePath(`/teams/${id}`);
  if (community.slug) revalidatePath(`/c/${community.slug}`);
  revalidatePath("/");
  return { ok: true, threadId: thread.id, playerId, path: threadPath(thread) };
}

export type PinThreadResult = { ok: true; pinned: boolean } | { ok: false; error: string };

/**
 * Pin one of your own posts to the top of your profile, or take it down. This is how a
 * standing thread works — a show's "post your on-air questions here", a group's rules —
 * without needing a whole communities system: people find it on your profile and comment.
 * Only the author pins; a moderator's powers are about removing things, not promoting them.
 */
export async function setThreadPinnedFor(user: SessionUser, threadId: string, pinned: boolean): Promise<PinThreadResult> {
  const thread = await prisma.thread.findUnique({ where: { id: threadId }, select: { id: true, authorId: true, playerId: true, pinnedAt: true } });
  if (!thread) return { ok: false, error: "That post no longer exists." };
  if (thread.authorId !== user.id) return { ok: false, error: "You can only pin your own posts." };
  if (pinned && thread.pinnedAt === null) {
    const already = await prisma.thread.count({ where: { authorId: user.id, pinnedAt: { not: null } } });
    if (already >= MAX_PINNED_THREADS) return { ok: false, error: `You can pin ${MAX_PINNED_THREADS} posts — unpin one first.` };
  }
  await prisma.thread.update({ where: { id: threadId }, data: { pinnedAt: pinned ? new Date() : null } });
  revalidatePath(`/u/${user.id}`);
  revalidatePath(threadPath(thread));
  return { ok: true, pinned };
}

export type CreateCommentResult =
  | { ok: true; commentId: string; commentCount: number }
  | { ok: false; error: string };

export async function createCommentFor(
  user: SessionUser,
  threadId: string,
  input: { body: unknown; parentId?: string | null },
): Promise<CreateCommentResult> {
  const parsed = commentInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };

  const thread = await prisma.thread.findUnique({ where: { id: threadId }, select: threadEventSelect });
  if (!thread) return { ok: false, error: "That thread no longer exists." };

  // Replies go one level deep: you answer a comment, not a reply. Checking the parent here
  // is also what stops a reply being attached to some other thread's comment.
  const parentId = input.parentId ?? null;
  if (parentId !== null) {
    const parent = await prisma.comment.findUnique({ where: { id: parentId }, select: { threadId: true, parentId: true } });
    if (!parent || parent.threadId !== threadId) return { ok: false, error: "That comment is gone." };
    if (parent.parentId !== null) return { ok: false, error: "You can reply to a comment, but not to a reply." };
  }

  const recent = await prisma.comment.findFirst({
    where: { authorId: user.id, createdAt: { gte: new Date(Date.now() - COMMENT_COOLDOWN_MS) } },
    select: { id: true },
  });
  if (recent) return { ok: false, error: "Slow down — you just commented." };

  const screening = screenFields(parsed.data.body);
  if (screening.action === "block") {
    await recordFlag({
      kind: ContentFlagKind.COMMENT,
      screening,
      text: parsed.data.body,
      authorId: user.id,
      path: threadPath(thread),
      payload: { kind: "COMMENT", threadId, parentId, body: parsed.data.body },
    }).catch((err) => console.error("[comments] flag failed", err));
    return { ok: false, error: BLOCKED_MESSAGE };
  }

  const mentions = await resolveMentions(parsed.data.body);
  const comment = await prisma.comment.create({
    data: { threadId, authorId: user.id, body: parsed.data.body, parentId, mentions: { create: mentions } },
    select: { id: true },
  });
  await notifyMentions({ userIds: mentions.map((m) => m.userId), authorId: user.id, authorName: user.username, thread, commentId: comment.id, excerpt: parsed.data.body }).catch(
    (err) => console.error("[comments] mention notify failed", err),
  );
  await recordFlag({
    kind: ContentFlagKind.COMMENT,
    screening,
    text: parsed.data.body,
    authorId: user.id,
    targetId: comment.id,
    path: `${threadPath(thread)}#comments`,
  }).catch((err) => console.error("[comments] flag failed", err));
  const commentCount = await prisma.comment.count({ where: { threadId } });
  await notifyThreadThreshold(thread, "COMMENTS_OVER", commentCount).catch((err) =>
    console.error("[comments] notify failed", err),
  );

  revalidatePath(threadPath(thread));
  for (const t of thread.players) revalidatePath(`/players/${t.player.id}`);
  return { ok: true, commentId: comment.id, commentCount };
}

export type ReinstateResult = { ok: true; path: string } | { ok: false; error: string };

/**
 * Writes content the language filter refused, because a moderator decided it was wrong.
 * Deliberately skips both the filter (that's the whole point) and the posting cooldown
 * (the delay is the author's brake, and this isn't the author posting) — but it still
 * writes as the original author, so the byline is theirs and nothing is put in anyone's
 * mouth. Callers check the moderator; this takes the payload the flag kept.
 */
export async function reinstateFlagged(
  authorId: string,
  payload: FlagPayload,
): Promise<ReinstateResult> {
  if (payload.kind === "THREAD") {
    const found = new Set(
      (await prisma.player.findMany({ where: { id: { in: payload.playerIds } }, select: { id: true } })).map((p) => p.id),
    );
    const tags = payload.playerIds.filter((id) => found.has(id));
    const thread = await prisma.thread.create({
      data: {
        playerId: tags[0] ?? null,
        authorId,
        title: payload.title,
        body: payload.body,
        players: { create: tags.map((id, order) => ({ playerId: id, order })) },
      },
      select: threadEventSelect,
    });
    await notifyNewThreads([thread]).catch((err) => console.error("[threads] notify failed", err));
    for (const id of tags) revalidatePath(`/players/${id}`);
    revalidatePath("/");
    return { ok: true, path: threadPath(thread) };
  }

  const thread = await prisma.thread.findUnique({ where: { id: payload.threadId }, select: threadEventSelect });
  if (!thread) return { ok: false, error: "That thread is gone, so there's nowhere to put this." };
  // The parent may have been deleted while this sat in the queue; fall back to a top-level
  // comment rather than refusing, since the text itself is what's being reinstated.
  const parent = payload.parentId
    ? await prisma.comment.findUnique({ where: { id: payload.parentId }, select: { id: true, threadId: true, parentId: true } })
    : null;
  const parentId = parent && parent.threadId === payload.threadId && parent.parentId === null ? parent.id : null;
  await prisma.comment.create({ data: { threadId: payload.threadId, authorId, body: payload.body, parentId } });
  const commentCount = await prisma.comment.count({ where: { threadId: payload.threadId } });
  await notifyThreadThreshold(thread, "COMMENTS_OVER", commentCount).catch((err) => console.error("[comments] notify failed", err));
  revalidatePath(threadPath(thread));
  return { ok: true, path: `${threadPath(thread)}#comments` };
}
