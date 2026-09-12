// PUT    /api/v1/me/roster/:playerId (bearer) → { onRoster: true, rosterSize }   (add)
// DELETE /api/v1/me/roster/:playerId (bearer) → { onRoster: false, rosterSize } (remove)
// Idempotent: adding a player already on the team is a no-op, not a toggle off.
import { api, requireApiUser, unwrap } from "@/lib/api";
import { toggleRosterPlayer } from "@/lib/actions/roster";
import { getRosterIds, isOnRoster } from "@/lib/queries/roster";

export const dynamic = "force-dynamic";

async function setOnRoster(playerId: string, wanted: boolean): Promise<Response> {
  const user = await requireApiUser();
  const current = await isOnRoster(user.id, playerId);
  if (current === wanted) {
    return Response.json({ onRoster: wanted, rosterSize: (await getRosterIds(user.id)).length });
  }
  const result = unwrap(await toggleRosterPlayer(playerId));
  return Response.json({ onRoster: result.onRoster, rosterSize: result.rosterSize });
}

export const PUT = api(async (_request, { params }) => setOnRoster((await params).playerId, true));
export const DELETE = api(async (_request, { params }) => setOnRoster((await params).playerId, false));
