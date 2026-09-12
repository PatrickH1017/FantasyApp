// GET /api/v1/players/:id?sort=top|recent&t=day|week|all → the player page in one call.
import { api, ApiError, intParam } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { countPicksForPlayer, getCurrentSeason, listTitles } from "@/lib/queries/league-winner";
import { listNotificationRules } from "@/lib/queries/notifications";
import { getPlayer } from "@/lib/queries/players";
import { countRosteredBy, isOnRoster } from "@/lib/queries/roster";
import { listThreadsForPlayer } from "@/lib/queries/threads";
import { threadSortSchema, topWindowSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = api(async (request, { params }) => {
  const { playerId } = await params;
  const url = new URL(request.url);
  const sort = threadSortSchema.parse(url.searchParams.get("sort"));
  const window = topWindowSchema.parse(url.searchParams.get("t"));

  const [player, user] = await Promise.all([getPlayer(playerId), getCurrentUser()]);
  if (!player) throw new ApiError(404, "Player not found.");

  const [threads, rosteredBy, onRoster, rules, season, titles] = await Promise.all([
    listThreadsForPlayer(playerId, { sort, window, viewerId: user?.id, limit: intParam(url, "limit", 50, 100) }),
    countRosteredBy(playerId),
    user ? isOnRoster(user.id, playerId) : Promise.resolve(false),
    user ? listNotificationRules(user.id, playerId) : Promise.resolve([]),
    getCurrentSeason(),
    listTitles(playerId),
  ]);
  const leagueWinnerPicks = season ? await countPicksForPlayer(season.year, playerId) : 0;

  return Response.json({
    player,
    threads: { sort, window, items: threads },
    rosteredBy,
    onRoster,
    rules,
    leagueWinner: { picks: leagueWinnerPicks, titles, seasonYear: season?.year ?? null },
  });
});
