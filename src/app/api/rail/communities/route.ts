// GET /api/rail/communities → { popular, mine } — the rail's Communities panel (DESIGN_NOTES §11).
import { api } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { listMyCommunities, listPopularCommunities } from "@/lib/queries/communities";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const user = await getCurrentUser();
  const [popular, mine] = await Promise.all([listPopularCommunities(user?.id ?? null, 8), user ? listMyCommunities(user.id) : Promise.resolve([])]);
  return Response.json({ popular, mine });
});
