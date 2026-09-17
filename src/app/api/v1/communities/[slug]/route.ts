// GET /api/v1/communities/:slug?sort=top|recent&t=day|week|all&feed=moments&limit= → { community, threads }
import { api, ApiError, intParam } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getCommunity } from "@/lib/queries/communities";
import { listThreadsForCommunity } from "@/lib/queries/threads";
import { threadSortSchema, topWindowSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

export const GET = api(async (request, { params }) => {
  const { slug } = await params;
  const url = new URL(request.url);
  const sort = threadSortSchema.parse(url.searchParams.get("sort"));
  const window = topWindowSchema.parse(url.searchParams.get("t"));
  const moments = url.searchParams.get("feed") === "moments";
  const user = await getCurrentUser();
  const community = await getCommunity(slug, user?.id ?? null);
  if (!community) throw new ApiError(404, "Community not found.");
  const viewerId = user?.id ?? null;
  const limit = intParam(url, "limit", 50, 100);
  const threads = await listThreadsForCommunity(community.id, moments ? { sort: "recent", window, viewerId, limit, kind: "MOMENT" } : { sort, window, viewerId, limit });
  return Response.json({ community, threads: { sort: moments ? "recent" : sort, window, moments, items: threads } });
});
