// GET /api/rail/roster/:teamSeasonId → { roster } — what the left rail's roster tab shows
// when opened (DESIGN_NOTES §11). Website-only, like /api/search: the rail is a desktop
// surface, so this isn't part of the mobile app's /api/v1 contract. Owner (or staff) only.
import { api, ApiError, requireApiUser } from "@/lib/api";
import { getRailRoster } from "@/lib/queries/rail";

export const dynamic = "force-dynamic";

export const GET = api(async (_request, { params }) => {
  const { teamSeasonId } = await params;
  const user = await requireApiUser();
  const roster = await getRailRoster(teamSeasonId, { id: user.id, role: user.role });
  if (!roster) throw new ApiError(404, "Not one of your teams.");
  return Response.json({ roster });
});
