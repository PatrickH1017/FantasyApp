// PUT /api/v1/league-winner/matches/:id/vote (bearer) { playerId } → { match }
// One vote per match, changeable until the round closes. Returns the match with fresh tallies.
import { z } from "zod";
import { api, ApiError, readJson, requireApiUser, unwrap } from "@/lib/api";
import { voteBracketMatch } from "@/lib/actions/league-winner";
import { getBracket, getCurrentSeason } from "@/lib/queries/league-winner";

export const dynamic = "force-dynamic";

export const PUT = api(async (request, { params }) => {
  const { matchId } = await params;
  const user = await requireApiUser();
  const { playerId } = await readJson(request, z.object({ playerId: z.string().min(1) }));
  unwrap(await voteBracketMatch(matchId, playerId));

  const season = await getCurrentSeason();
  const bracket = season ? await getBracket(season.year, user.id) : null;
  const match = bracket?.rounds.flatMap((r) => r.matches).find((m) => m.id === matchId);
  if (!match) throw new ApiError(404, "Match not found.");
  return Response.json({ match });
});
