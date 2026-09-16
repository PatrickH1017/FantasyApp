// GET /api/v1/teams → { divisions: [{ conference, division, teams: [...] }] }
// The 32 NFL teams as standings (DESIGN_NOTES §14): record, favourite count, and whether
// the caller has each one starred.
import { api } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { listTeams } from "@/lib/queries/teams";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const user = await getCurrentUser();
  const divisions = await listTeams(user?.id ?? null);
  return Response.json({ divisions });
});
