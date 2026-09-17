// GET  /api/v1/communities?q=&limit= → { communities } — the directory, most popular first (DESIGN_NOTES §11)
// POST /api/v1/communities (bearer) { name, description? } → 201 { id, slug }
import { z } from "zod";
import { api, intParam, readJson, requireApiUser, unwrap } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { listCommunities } from "@/lib/queries/communities";
import { createCommunityFor } from "@/lib/services/communities";

export const dynamic = "force-dynamic";

export const GET = api(async (request) => {
  const url = new URL(request.url);
  const user = await getCurrentUser();
  const communities = await listCommunities({ q: url.searchParams.get("q") ?? undefined, viewerId: user?.id ?? null, limit: intParam(url, "limit", 50, 200) });
  return Response.json({ communities });
});

export const POST = api(async (request) => {
  const user = await requireApiUser();
  const body = await readJson(request, z.object({ name: z.unknown(), description: z.unknown().optional() }));
  const result = unwrap(await createCommunityFor(user, body));
  return Response.json({ id: result.id, slug: result.slug }, { status: 201 });
});
