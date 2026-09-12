// POST /api/v1/players/:id/threads (bearer) { title, body } → 201 { threadId, playerId }
import { z } from "zod";
import { api, readJson, requireApiUser, unwrap } from "@/lib/api";
import { createThreadFor } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export const POST = api(async (request, { params }) => {
  const { playerId } = await params;
  const user = await requireApiUser();
  const body = await readJson(request, z.object({ title: z.unknown(), body: z.unknown() }));
  const result = unwrap(await createThreadFor(user, playerId, body));
  return Response.json({ threadId: result.threadId, playerId: result.playerId }, { status: 201 });
});
