// GET    /api/v1/threads/:id → { thread } (with body and comments)
// DELETE /api/v1/threads/:id (bearer; author, mod or admin) → 204
import { api, ApiError, requireApiUser, unwrap } from "@/lib/api";
import { deleteThread } from "@/lib/actions/moderation";
import { getCurrentUser } from "@/lib/auth";
import { getThread } from "@/lib/queries/threads";

export const dynamic = "force-dynamic";

export const GET = api(async (_request, { params }) => {
  const { threadId } = await params;
  const user = await getCurrentUser();
  const thread = await getThread(threadId, user?.id ?? null);
  if (!thread) throw new ApiError(404, "Thread not found.");
  return Response.json({ thread });
});

export const DELETE = api(async (_request, { params }) => {
  const { threadId } = await params;
  await requireApiUser();
  unwrap(await deleteThread(threadId));
  return new Response(null, { status: 204 });
});
