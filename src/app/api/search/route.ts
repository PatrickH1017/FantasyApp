// GET /api/search?q= → { players, users, threads } — the header dropdown's suggestions.
// The same query as /search, trimmed to a few of each. Website-only.
import { api, intParam } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { searchSite } from "@/lib/queries/search";
import { threadPath } from "@/lib/thread-path";

export const dynamic = "force-dynamic";

export const GET = api(async (request) => {
  const url = new URL(request.url);
  const user = await getCurrentUser();
  const results = await searchSite(url.searchParams.get("q") ?? "", user?.id ?? null, intParam(url, "limit", 4, 8));
  return Response.json({
    players: results.players.map((p) => ({ id: p.id, name: p.name, position: p.position, team: p.team, photoUrl: p.photoUrl, injuryStatus: p.injuryStatus })),
    users: results.users.map((u) => ({ id: u.id, displayName: u.displayName })),
    threads: results.threads.map((t) => ({ id: t.id, title: t.title, path: threadPath(t) })),
  });
});
