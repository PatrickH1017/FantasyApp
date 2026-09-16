// GET /api/rail/scoreboard → { scoreboard } — this NFL week's games with live scores, for
// the rail's right side (DESIGN_NOTES §11). Public: it's the league's public scoreboard.
// Website-only, like the rest of /api/rail.
import { api } from "@/lib/api";
import { getScoreboard } from "@/lib/queries/scoreboard";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const scoreboard = await getScoreboard();
  return Response.json({ scoreboard });
});
