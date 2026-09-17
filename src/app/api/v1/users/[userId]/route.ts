// GET /api/v1/users/:id?tab=threads|comments|team|followers|following → { profile, <tab> }
import { api, ApiError, intParam } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getRoster } from "@/lib/queries/roster";
import { getUserProfile, listFollowers, listFollowing, listUserComments, listUserThreads } from "@/lib/queries/users";

export const dynamic = "force-dynamic";

export const GET = api(async (request, { params }) => {
  const { userId } = await params;
  const url = new URL(request.url);
  const tab = url.searchParams.get("tab") ?? "threads";
  const limit = intParam(url, "limit", 50, 100);
  const user = await getCurrentUser();
  const profile = await getUserProfile(userId, user?.id ?? null);
  if (!profile) throw new ApiError(404, "User not found.");

  switch (tab) {
    case "threads":
      return Response.json({ profile, threads: await listUserThreads(userId, user?.id ?? null, limit) });
    case "comments":
      return Response.json({ profile, comments: await listUserComments(userId, limit) });
    case "players":
    case "team": {
      // "players" is the name; "team" is accepted for older callers (DESIGN_NOTES §11).
      const visible = profile.isRosterPublic || profile.isViewer;
      return Response.json({ profile, players: visible ? await getRoster(userId) : null });
    }
    case "followers":
      return Response.json({ profile, followers: await listFollowers(userId, limit) });
    case "following":
      return Response.json({ profile, following: await listFollowing(userId, limit) });
    default:
      throw new ApiError(400, "tab must be threads, comments, players, followers or following.");
  }
});
