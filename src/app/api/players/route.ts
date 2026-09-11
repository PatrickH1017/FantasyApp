// Read-only JSON API — the same query the homepage uses, exposed for a future mobile
// client. GET /api/players?q=chase&position=WR
import { listPlayers } from "@/lib/queries/players";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const players = await listPlayers({
    q: searchParams.get("q") ?? undefined,
    position: searchParams.get("position") ?? undefined,
    limit: 200,
  });
  return Response.json({ players });
}
