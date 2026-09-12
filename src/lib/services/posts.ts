// Creating threads and comments, shared by the website's Server Actions and /api/v1.
// These take an already-authenticated user: callers do `getCurrentUser()` themselves
// (never export these from a "use server" file — a client could pass any user it likes).
import "server-only";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { notifyNewThreads, notifyThreadThreshold } from "@/lib/notifications/dispatch";
import { commentInputSchema, firstIssueMessage, threadInputSchema } from "@/lib/validation";

/** Minimum gaps between two posts from the same user. Cheap spam brakes, not real rate limiting. */
const THREAD_COOLDOWN_MS = 20_000;
const COMMENT_COOLDOWN_MS = 5_000;

export type CreateThreadResult =
  | { ok: true; threadId: string; playerId: string }
  | { ok: false; error: string };

export async function createThreadFor(
  user: SessionUser,
  playerId: string,
  input: { title: unknown; body: unknown; poll?: unknown },
): Promise<CreateThreadResult> {
  const parsed = threadInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };

  const player = await prisma.player.findUnique({ where: { id: playerId }, select: { id: true } });
  if (!player) return { ok: false, error: "That player no longer exists." };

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
      ...(poll
        ? { poll: { create: { options: { create: poll.options.map((o, order) => ({ playerId: o.playerId ?? null, label: o.label, order })) } } } }
        : {}),
    },
    select: {
      id: true,
      playerId: true,
      title: true,
      seedKey: true,
      authorId: true,
      player: { select: { name: true } },
    },
  });
  await notifyNewThreads([thread]).catch((err) => console.error("[threads] notify failed", err));

  revalidatePath(`/players/${playerId}`);
  revalidatePath("/");
  return { ok: true, threadId: thread.id, playerId };
}

export type CreateCommentResult =
  | { ok: true; commentId: string; commentCount: number }
  | { ok: false; error: string };

export async function createCommentFor(
  user: SessionUser,
  threadId: string,
  input: { body: unknown },
): Promise<CreateCommentResult> {
  const parsed = commentInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };

  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
    select: {
      id: true,
      playerId: true,
      title: true,
      seedKey: true,
      authorId: true,
      player: { select: { name: true } },
    },
  });
  if (!thread) return { ok: false, error: "That thread no longer exists." };

  const recent = await prisma.comment.findFirst({
    where: { authorId: user.id, createdAt: { gte: new Date(Date.now() - COMMENT_COOLDOWN_MS) } },
    select: { id: true },
  });
  if (recent) return { ok: false, error: "Slow down — you just commented." };

  const comment = await prisma.comment.create({
    data: { threadId, authorId: user.id, body: parsed.data.body },
    select: { id: true },
  });
  const commentCount = await prisma.comment.count({ where: { threadId } });
  await notifyThreadThreshold(thread, "COMMENTS_OVER", commentCount).catch((err) =>
    console.error("[comments] notify failed", err),
  );

  revalidatePath(`/players/${thread.playerId}/threads/${threadId}`);
  revalidatePath(`/players/${thread.playerId}`);
  return { ok: true, commentId: comment.id, commentCount };
}
