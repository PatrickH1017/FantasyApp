"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { notifyThreadThreshold } from "@/lib/notifications/dispatch";
import { voteValueSchema } from "@/lib/validation";
import type { ViewerVote } from "@/lib/queries/threads";

export type VoteResult =
  | { ok: true; score: number; viewerVote: ViewerVote }
  | { ok: false; error: "unauthorized" | "invalid" | "not_found" };

/**
 * Reddit-style toggle: clicking the same arrow again removes the vote, clicking the other
 * arrow flips it. Thread.score is recomputed from the Vote table inside the transaction
 * (rather than incremented) so the denormalized value can never drift from the truth.
 */
export async function voteOnThread(threadId: string, rawValue: number): Promise<VoteResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "unauthorized" };

  const parsedValue = voteValueSchema.safeParse(rawValue);
  if (!parsedValue.success) return { ok: false, error: "invalid" };
  const value = parsedValue.data;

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
  if (!thread) return { ok: false, error: "not_found" };

  const result = await prisma.$transaction(async (tx) => {
    const key = { threadId_userId: { threadId, userId: user.id } };
    const existing = await tx.vote.findUnique({ where: key, select: { value: true } });

    let viewerVote: ViewerVote;
    if (existing?.value === value) {
      await tx.vote.delete({ where: key });
      viewerVote = 0;
    } else if (existing) {
      await tx.vote.update({ where: key, data: { value } });
      viewerVote = value;
    } else {
      await tx.vote.create({ data: { threadId, userId: user.id, value } });
      viewerVote = value;
    }

    const agg = await tx.vote.aggregate({ where: { threadId }, _sum: { value: true } });
    const score = agg._sum.value ?? 0;
    await tx.thread.update({ where: { id: threadId }, data: { score } });

    return { score, viewerVote };
  });

  await notifyThreadThreshold(thread, "SCORE_OVER", result.score).catch((err) =>
    console.error("[votes] notify failed", err),
  );

  revalidatePath(`/players/${thread.playerId}`);
  revalidatePath(`/players/${thread.playerId}/threads/${threadId}`);
  return { ok: true, ...result };
}
