// GET /api/v1/players?q=&position=&limit=&untracked=1 → { players, rosteredIds }  (the website's list;
// untracked=1 also searches the fantasy draft pool, e.g. for poll options)
import { api, intParam } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { listPlayers } from "@/lib/queries/players";
import { getRosterIds } from "@/lib/queries/roster";

export const dynamic = "force-dynamic";

export const GET = api(async (request) => {
  const url = new URL(request.url);
  const user = await getCurrentUser();
  const [players, rosteredIds] = await Promise.all([
    listPlayers({
      q: url.searchParams.get("q") ?? undefined,
      position: url.searchParams.get("position") ?? undefined,
      includeUntracked: url.searchParams.get("untracked") === "1",
      limit: intParam(url, "limit", 200, 500),
    }),
    user ? getRosterIds(user.id) : Promise.resolve([]),
  ]);
  return Response.json({ players, rosteredIds });
});
