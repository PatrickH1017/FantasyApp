// GET /api/search?q= → { players, users, threads, signedIn } — the header dropdown's suggestions.
// Each player carries `onRoster` for the signed-in viewer, so the row's add/remove button
// knows its starting state (DESIGN_NOTES §11).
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
  const rostered = new Set(results.rosteredIds);
  return Response.json({
    signedIn: user !== null,
    players: results.players.map((p) => ({ id: p.id, name: p.name, position: p.position, team: p.team, photoUrl: p.photoUrl, injuryStatus: p.injuryStatus, onRoster: rostered.has(p.id) })),
    users: results.users.map((u) => ({ id: u.id, username: u.username, avatarUrl: u.avatarUrl })),
    threads: results.threads.map((t) => ({ id: t.id, title: t.title, path: threadPath(t) })),
  });
});
