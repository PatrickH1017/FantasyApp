// GET /api/players/:playerId?sort=top|recent&t=day|week|all
import { getPlayer } from "@/lib/queries/players";
import { listThreadsForPlayer } from "@/lib/queries/threads";
import { threadSortSchema, topWindowSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ playerId: string }> },
) {
  const { playerId } = await params;
  const player = await getPlayer(playerId);
  if (!player) return Response.json({ error: "Not found" }, { status: 404 });

  const { searchParams } = new URL(request.url);
  const threads = await listThreadsForPlayer(playerId, {
    sort: threadSortSchema.parse(searchParams.get("sort")),
    window: topWindowSchema.parse(searchParams.get("t")),
  });
  return Response.json({ player, threads });
}
