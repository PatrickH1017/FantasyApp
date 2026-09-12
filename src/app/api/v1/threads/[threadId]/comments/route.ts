// POST /api/v1/threads/:id/comments (bearer) { body } → 201 { commentId, commentCount }
import { z } from "zod";
import { api, readJson, requireApiUser, unwrap } from "@/lib/api";
import { createCommentFor } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export const POST = api(async (request, { params }) => {
  const { threadId } = await params;
  const user = await requireApiUser();
  const body = await readJson(request, z.object({ body: z.unknown() }));
  const result = unwrap(await createCommentFor(user, threadId, body));
  return Response.json({ commentId: result.commentId, commentCount: result.commentCount }, { status: 201 });
});
