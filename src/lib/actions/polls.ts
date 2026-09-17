"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { canModerate } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getPollVoters, type PollView, type PollVoters } from "@/lib/queries/threads";
import { threadPath } from "@/lib/thread-path";

export type PollVoteResult = { ok: true; poll: PollView } | { ok: false; error: string };

export type PollVotersResult = { ok: true; voters: PollVoters } | { ok: false; error: string };

/** Staff only: who voted for which option — for support cases, never shown to regular users (DESIGN_NOTES §11). */
export async function revealPollVoters(pollId: string): Promise<PollVotersResult> {
  const user = await getCurrentUser();
  if (!canModerate(user)) return { ok: false, error: "Only moderators can see who voted." };
  const voters = await getPollVoters(pollId);
  if (!voters) return { ok: false, error: "That poll is gone." };
  return { ok: true, voters };
}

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
