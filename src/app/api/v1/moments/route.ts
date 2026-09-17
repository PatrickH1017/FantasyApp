// POST /api/v1/moments (bearer) { body, mediaUrl?, isHighlight?, playerIds?, teamIds?, communityId? } → 201 { threadId, playerId, path }
// GET  /api/v1/moments?sort=recent|top&top=day|week|all&playerId=&limit= → { moments }
import { z } from "zod";
import { api, intParam, readJson, requireApiUser, unwrap } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { listMoments } from "@/lib/queries/threads";
import { createMomentFor } from "@/lib/services/posts";
import { topWindowSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = api(async (request) => {
  const url = new URL(request.url);
  const user = await getCurrentUser();
  const sort = url.searchParams.get("sort") === "top" ? "top" : "recent";
  const moments = await listMoments({
    sort,
    window: topWindowSchema.parse(url.searchParams.get("top")),
    viewerId: user?.id ?? null,
    limit: intParam(url, "limit", 20, 50),
    playerId: url.searchParams.get("playerId") ?? undefined,
  });
  return Response.json({ moments });
});

export const POST = api(async (request) => {
  const user = await requireApiUser();
  const body = await readJson(
    request,
    z.object({
      body: z.unknown(),
      mediaUrl: z.unknown().optional(),
      isHighlight: z.unknown().optional(),
      playerIds: z.array(z.string()).max(10).optional(),
      teamIds: z.array(z.string()).max(10).optional(),
      communityId: z.string().max(64).optional(),
    }),
  );
  const result = unwrap(await createMomentFor(user, body.playerIds ?? [], body));
  return Response.json({ threadId: result.threadId, playerId: result.playerId, path: result.path }, { status: 201 });
});
