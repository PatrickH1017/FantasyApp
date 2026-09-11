"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { notifyThreadThreshold } from "@/lib/notifications/dispatch";
import { commentInputSchema, firstIssueMessage } from "@/lib/validation";

export type CommentFormState = {
  error?: string;
  /** Incremented on success so the form can reset itself. */
  submitted: number;
  values?: { body: string };
};

const COMMENT_COOLDOWN_MS = 5_000;

export async function createComment(
  threadId: string,
  prev: CommentFormState,
  formData: FormData,
): Promise<CommentFormState> {
  const values = { body: String(formData.get("body") ?? "") };

  const user = await getCurrentUser();
  if (!user) return { ...prev, error: "Sign in to comment.", values };

  const parsed = commentInputSchema.safeParse(values);
  if (!parsed.success) return { ...prev, error: firstIssueMessage(parsed.error), values };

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
  if (!thread) return { ...prev, error: "That thread no longer exists.", values };

  const recent = await prisma.comment.findFirst({
    where: { authorId: user.id, createdAt: { gte: new Date(Date.now() - COMMENT_COOLDOWN_MS) } },
    select: { id: true },
  });
  if (recent) return { ...prev, error: "Slow down — you just commented.", values };

  await prisma.comment.create({
    data: { threadId, authorId: user.id, body: parsed.data.body },
  });
  const commentCount = await prisma.comment.count({ where: { threadId } });
  await notifyThreadThreshold(thread, "COMMENTS_OVER", commentCount).catch((err) =>
    console.error("[comments] notify failed", err),
  );

  revalidatePath(`/players/${thread.playerId}/threads/${threadId}`);
  revalidatePath(`/players/${thread.playerId}`);
  return { submitted: prev.submitted + 1 };
}
