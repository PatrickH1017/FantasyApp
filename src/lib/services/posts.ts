// Creating threads and comments, shared by the website's Server Actions and /api/v1.
// These take an already-authenticated user: callers do `getCurrentUser()` themselves
// (never export these from a "use server" file — a client could pass any user it likes).
import "server-only";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { notifyNewThreads, notifyThreadThreshold, threadEventSelect } from "@/lib/notifications/dispatch";
import { threadPath } from "@/lib/thread-path";
import { commentInputSchema, firstIssueMessage, MAX_PINNED_THREADS, threadInputSchema } from "@/lib/validation";

/** Minimum gaps between two posts from the same user. Cheap spam brakes, not real rate limiting. */
const THREAD_COOLDOWN_MS = 20_000;
/** Enough for a start/sit poll with a few names; more than that is a list, not a post. */
export const MAX_THREAD_PLAYERS = 6;
const COMMENT_COOLDOWN_MS = 5_000;

export type CreateThreadResult =
  | { ok: true; threadId: string; playerId: string | null; path: string }
  | { ok: false; error: string };

/**
 * A new post. `playerIds` are the players it's about, primary first — none for a general
 * post; players named in a poll are tagged too, so a start/sit poll shows up on both
 * players' pages.
 */
export async function createThreadFor(
  user: SessionUser,
  playerIds: string[],
  input: { title: unknown; body: unknown; poll?: unknown },
): Promise<CreateThreadResult> {
  const parsed = threadInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };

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

  const poll = parsed.data.poll;
  const thread = await prisma.thread.create({
    data: {
      playerId,
      authorId: user.id,
      title: parsed.data.title,
      body: parsed.data.body,
      players: { create: tags.map((id, order) => ({ playerId: id, order })) },
      ...(poll
        ? { poll: { create: { options: { create: poll.options.map((o, order) => ({ playerId: o.playerId ?? null, label: o.label, order })) } } } }
        : {}),
    },
    select: threadEventSelect,
  });
  await notifyNewThreads([thread]).catch((err) => console.error("[threads] notify failed", err));

  for (const id of tags) revalidatePath(`/players/${id}`);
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

  const comment = await prisma.comment.create({
    data: { threadId, authorId: user.id, body: parsed.data.body, parentId },
    select: { id: true },
  });
  const commentCount = await prisma.comment.count({ where: { threadId } });
  await notifyThreadThreshold(thread, "COMMENTS_OVER", commentCount).catch((err) =>
    console.error("[comments] notify failed", err),
  );

  revalidatePath(threadPath(thread));
  for (const t of thread.players) revalidatePath(`/players/${t.player.id}`);
  return { ok: true, commentId: comment.id, commentCount };
}
