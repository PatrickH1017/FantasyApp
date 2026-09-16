// GET /api/rail/favorites → { teams } — the signed-in viewer's favourite NFL teams with
// their record and playoff seeding, for the rail's right side (DESIGN_NOTES §11).
import { api, requireApiUser } from "@/lib/api";
import { listFavoriteTeamStandings } from "@/lib/queries/teams";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const user = await requireApiUser();
  const teams = await listFavoriteTeamStandings(user.id);
  return Response.json({ teams });
});
