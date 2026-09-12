"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { PollView } from "@/lib/queries/threads";
import { threadPath } from "@/lib/thread-path";

export type PollVoteResult = { ok: true; poll: PollView } | { ok: false; error: string };

/** Cast or change your vote on a start/sit poll. One per person; a second vote replaces the first. */
export async function votePoll(pollId: string, optionId: string): Promise<PollVoteResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to vote." };
  const option = await prisma.pollOption.findFirst({
    where: { id: optionId, pollId },
    select: { poll: { select: { thread: { select: { id: true, playerId: true, players: { select: { playerId: true } } } } } } },
  });
  if (!option) return { ok: false, error: "That option isn't on this poll." };

  await prisma.pollVote.upsert({
    where: { pollId_userId: { pollId, userId: user.id } },
    create: { pollId, optionId, userId: user.id },
    update: { optionId },
  });
  const poll = await prisma.poll.findUniqueOrThrow({
    where: { id: pollId },
    select: {
      id: true,
      options: { orderBy: { order: "asc" }, select: { id: true, label: true, playerId: true, _count: { select: { votes: true } } } },
      votes: { where: { userId: user.id }, select: { optionId: true }, take: 1 },
    },
  });
  const { thread } = option.poll;
  for (const t of thread.players) revalidatePath(`/players/${t.playerId}`);
  revalidatePath(threadPath(thread));
  revalidatePath("/");
  const options = poll.options.map((o) => ({ id: o.id, label: o.label, playerId: o.playerId, votes: o._count.votes }));
  return { ok: true, poll: { id: poll.id, total: options.reduce((a, o) => a + o.votes, 0), options, viewerOptionId: poll.votes[0]?.optionId ?? null } };
}
