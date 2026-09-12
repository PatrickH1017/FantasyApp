// GET /api/v1/home?top=day|week|all → everything the app's home screen shows in one call.
// Anonymous: trending, top posts, official news feed, League Winner season summary.
// Signed in (bearer): plus your roster feed and the "people you follow" feed.
import { api, intParam } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getCurrentSeason } from "@/lib/queries/league-winner";
import { getRoster, listRosterFeedPerPlayer } from "@/lib/queries/roster";
import { listRecentOfficialThreads, listTopThreads } from "@/lib/queries/threads";
import { getTrendingPlayers } from "@/lib/queries/trending";
import { listFollowingFeed } from "@/lib/queries/users";
import { topWindowSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = api(async (request) => {
  const url = new URL(request.url);
  const window = topWindowSchema.parse(url.searchParams.get("top"));
  const limit = intParam(url, "limit", 10, 50);
  const user = await getCurrentUser();
  const viewerId = user?.id ?? null;

  const [trending, top, news, season, roster, rosterFeed, following] = await Promise.all([
    getTrendingPlayers(8),
    listTopThreads({ window, viewerId, limit }),
    listRecentOfficialThreads({ viewerId, limit }),
    getCurrentSeason(),
    user ? getRoster(user.id) : Promise.resolve([]),
    user ? listRosterFeedPerPlayer(user.id, 5) : Promise.resolve([]),
    user ? listFollowingFeed(user.id, limit) : Promise.resolve([]),
  ]);

  return Response.json({
    trending,
    top: { window, threads: top },
    news,
    season,
    ...(user ? { roster, rosterFeed, following } : {}),
  });
});
