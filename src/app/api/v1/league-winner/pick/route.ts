// PUT    /api/v1/league-winner/pick (bearer) { playerId } → { pick }   (make or change your pick)
// DELETE /api/v1/league-winner/pick (bearer)              → 204       (remove it)
// Both refuse once predictions close, exactly like the website.
import { z } from "zod";
import { api, readJson, requireApiUser, unwrap } from "@/lib/api";
import { clearLeagueWinnerPick, setLeagueWinnerPick } from "@/lib/actions/league-winner";
import { getCurrentSeason, getUserPick } from "@/lib/queries/league-winner";

export const dynamic = "force-dynamic";

export const PUT = api(async (request) => {
  const user = await requireApiUser();
  const { playerId } = await readJson(request, z.object({ playerId: z.string().min(1) }));
  unwrap(await setLeagueWinnerPick(playerId));
  const season = await getCurrentSeason();
  return Response.json({ pick: season ? await getUserPick(season.year, user.id) : null });
});

export const DELETE = api(async () => {
  await requireApiUser();
  unwrap(await clearLeagueWinnerPick());
  return new Response(null, { status: 204 });
});
