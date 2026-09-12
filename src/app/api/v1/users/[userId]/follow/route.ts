// PUT /api/v1/users/:id/follow (bearer) { following: boolean } → { following, followerCount }
// Idempotent: the app says what it wants, not "toggle".
import { z } from "zod";
import { api, ApiError, readJson, requireApiUser, unwrap } from "@/lib/api";
import { toggleFollow } from "@/lib/actions/follows";
import { getUserProfile } from "@/lib/queries/users";

export const dynamic = "force-dynamic";

export const PUT = api(async (request, { params }) => {
  const { userId } = await params;
  const user = await requireApiUser();
  const { following } = await readJson(request, z.object({ following: z.boolean() }));
  const profile = await getUserProfile(userId, user.id);
  if (!profile) throw new ApiError(404, "User not found.");
  if (profile.viewerFollows === following) {
    return Response.json({ following, followerCount: profile.followerCount });
  }
  const result = unwrap(await toggleFollow(userId));
  return Response.json({ following: result.following, followerCount: result.followerCount });
});
