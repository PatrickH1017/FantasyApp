// GET /api/rail/league/:leagueId → { panel } — the Hub's rail panel: polls, members,
// settings (DESIGN_NOTES §11). Same gate as the league pages: staff anywhere, anyone in
// the public demo; everything else is a 404 so a private league's members don't leak.
import { api, ApiError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { canModerate } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getLeaguePanel } from "@/lib/queries/league-panel";

export const dynamic = "force-dynamic";

export const GET = api(async (_request, { params }) => {
  const { leagueId } = await params;
  const user = await getCurrentUser();
  if (!(user && canModerate(user))) {
    const league = await prisma.fantasyLeague.findUnique({ where: { id: leagueId }, select: { showcase: true } });
    if (!league?.showcase) throw new ApiError(404, "League not found.");
  }
  const panel = await getLeaguePanel(leagueId, user);
  if (!panel) throw new ApiError(404, "League not found.");
  return Response.json({ panel });
});
