// GET /api/fantasy/draft/:seasonId — the draft room's poll. Runs the pick clock (an
// expired clock or an autopilot team means a pick gets made right here) and returns the
// room's state. Website-only and admin-gated like the rest of the fantasy preview; not
// part of the /api/v1 app API.
import { api, fail } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { runDraftClock } from "@/lib/fantasy/service";
import { isAdmin } from "@/lib/permissions";
import { getDraftRoom } from "@/lib/queries/fantasy";

export const dynamic = "force-dynamic";

export const GET = api(async (_request, { params }) => {
  if (!isAdmin(await getCurrentUser())) return fail(404, "Not found.");
  const { seasonId } = await params;
  await runDraftClock(seasonId);
  const room = await getDraftRoom(seasonId);
  if (!room) return fail(404, "Not found.");
  return Response.json(room, { headers: { "cache-control": "no-store" } });
});
