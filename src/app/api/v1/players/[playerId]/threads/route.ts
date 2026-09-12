// POST /api/v1/players/:id/threads (bearer) { title, body, poll?, playerIds? } → 201 { threadId, playerId, path }
// The route's player is the primary tag; playerIds adds more.
import { z } from "zod";
import { api, readJson, requireApiUser, unwrap } from "@/lib/api";
import { createThreadFor } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export const POST = api(async (request, { params }) => {
  const { playerId } = await params;
  const user = await requireApiUser();
  const body = await readJson(request, z.object({ title: z.unknown(), body: z.unknown(), poll: z.unknown().optional(), playerIds: z.array(z.string()).max(10).optional() }));
  const result = unwrap(await createThreadFor(user, [playerId, ...(body.playerIds ?? [])], body));
  return Response.json({ threadId: result.threadId, playerId: result.playerId, path: result.path }, { status: 201 });
});
