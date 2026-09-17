// POST /api/v1/threads (bearer) { title, body, poll?, playerIds?, teamIds?, communityId? } → 201 { threadId, playerId, path }
// A post about whichever players are tagged — or none (a general post, at /threads/:id).
import { z } from "zod";
import { api, readJson, requireApiUser, unwrap } from "@/lib/api";
import { createThreadFor } from "@/lib/services/posts";

export const dynamic = "force-dynamic";

export const POST = api(async (request) => {
  const user = await requireApiUser();
  const body = await readJson(request, z.object({ title: z.unknown(), body: z.unknown(), poll: z.unknown().optional(), playerIds: z.array(z.string()).max(10).optional(), teamIds: z.array(z.string()).max(10).optional(), communityId: z.string().max(64).optional() }));
  const result = unwrap(await createThreadFor(user, body.playerIds ?? [], body));
  return Response.json({ threadId: result.threadId, playerId: result.playerId, path: result.path }, { status: 201 });
});
