// DELETE /api/v1/comments/:id (bearer; author, mod or admin) → 204
import { api, requireApiUser, unwrap } from "@/lib/api";
import { deleteComment } from "@/lib/actions/moderation";

export const dynamic = "force-dynamic";

export const DELETE = api(async (_request, { params }) => {
  const { commentId } = await params;
  await requireApiUser();
  unwrap(await deleteComment(commentId));
  return new Response(null, { status: 204 });
});
