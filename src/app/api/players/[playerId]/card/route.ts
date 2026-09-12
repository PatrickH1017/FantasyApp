// GET /api/players/:id/card → { player, gameLog } — what the player overlay (the card that
// opens when you tap a player inside a fantasy league) needs. Website-only; public data,
// but simulated stat lines only come back for the admin, as on the player page.
import { api, fail } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { isAdmin } from "@/lib/permissions";
import { getPlayer, getPlayerGameLog } from "@/lib/queries/players";
import { teamName } from "@/lib/teams";

export const dynamic = "force-dynamic";

export const GET = api(async (_request, { params }) => {
  const { playerId } = await params;
  const [player, user] = await Promise.all([getPlayer(playerId), getCurrentUser()]);
  if (!player) return fail(404, "Not found.");
  const gameLog = await getPlayerGameLog(player.id, player.position, player.team, isAdmin(user));
  return Response.json({
    player: {
      id: player.id,
      name: player.name,
      team: player.team,
      teamName: teamName(player.team),
      position: player.position,
      number: player.number,
      injuryStatus: player.injuryStatus,
      injuryBodyPart: player.injuryBodyPart,
      photoUrl: player.photoUrl,
      searchRank: player.searchRank,
    },
    gameLog,
  });
});
