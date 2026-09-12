// PUT /api/v1/threads/:id/poll (bearer) { optionId } → { poll }
// Vote on the thread's start/sit poll; voting again moves your vote.
import { z } from "zod";
import { api, fail, readJson, requireApiUser, unwrap } from "@/lib/api";
import { votePoll } from "@/lib/actions/polls";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const PUT = api(async (request, { params }) => {
  const { threadId } = await params;
  await requireApiUser();
  const { optionId } = await readJson(request, z.object({ optionId: z.string().min(1) }));
  const poll = await prisma.poll.findUnique({ where: { threadId }, select: { id: true } });
  if (!poll) return fail(404, "This thread has no poll.");
  const result = unwrap(await votePoll(poll.id, optionId));
  return Response.json({ poll: result.poll });
});
