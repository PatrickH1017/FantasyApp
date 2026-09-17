// PUT /api/v1/communities/:slug/membership (bearer) { joined: boolean } → { joined, memberCount }
// Idempotent, like /users/:id/follow.
import { z } from "zod";
import { api, ApiError, readJson, requireApiUser, unwrap } from "@/lib/api";
import { toggleCommunityMembership } from "@/lib/actions/communities";
import { getCommunity } from "@/lib/queries/communities";

export const dynamic = "force-dynamic";

export const PUT = api(async (request, { params }) => {
  const { slug } = await params;
  const user = await requireApiUser();
  const { joined } = await readJson(request, z.object({ joined: z.boolean() }));
  const community = await getCommunity(slug, user.id);
  if (!community) throw new ApiError(404, "Community not found.");
  if (community.viewerJoined === joined) return Response.json({ joined, memberCount: community.memberCount });
  const result = unwrap(await toggleCommunityMembership(community.id));
  return Response.json({ joined: result.joined, memberCount: result.memberCount });
});
