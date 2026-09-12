// GET /api/v1/league-winner → the whole League Winner screen in one call:
// { season, standings, bracket, pastSeasons, callers, yourPick, eligible }
// `eligible` is only sent while picks are open; `bracket` only once it has started.
import { api } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import {
  getBracket,
  getCurrentSeason,
  getPickStandings,
  getUserPick,
  listCallers,
  listEligiblePlayers,
  listPastSeasons,
} from "@/lib/queries/league-winner";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const [user, season] = await Promise.all([getCurrentUser(), getCurrentSeason()]);
  if (!season) {
    return Response.json({ season: null, pastSeasons: await listPastSeasons(Number.MAX_SAFE_INTEGER) });
  }

  const [standings, bracket, pastSeasons, callers, yourPick, eligible] = await Promise.all([
    getPickStandings(season.year, 10),
    season.bracketRound > 0 ? getBracket(season.year, user?.id ?? null) : Promise.resolve(null),
    listPastSeasons(season.year),
    season.winner ? listCallers(season.year, season.winner.id) : Promise.resolve([]),
    user ? getUserPick(season.year, user.id) : Promise.resolve(null),
    season.isOpen ? listEligiblePlayers(season.minRank) : Promise.resolve(null),
  ]);

  return Response.json({ season, standings, bracket, pastSeasons, callers, yourPick, eligible });
});
