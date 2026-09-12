// PUT /api/v1/threads/:id/vote (bearer) { value: 1 | -1 } → { score, viewerVote }
// Reddit-style toggle, same as the website: sending the vote you already have removes it.
import { z } from "zod";
import { api, readJson, requireApiUser, unwrap } from "@/lib/api";
import { voteOnThread } from "@/lib/actions/votes";

export const dynamic = "force-dynamic";

export const PUT = api(async (request, { params }) => {
  const { threadId } = await params;
  await requireApiUser();
  const { value } = await readJson(request, z.object({ value: z.union([z.literal(1), z.literal(-1)]) }));
  const result = unwrap(await voteOnThread(threadId, value));
  return Response.json({ score: result.score, viewerVote: result.viewerVote });
});
