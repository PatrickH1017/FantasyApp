// GET /api/v1/teams/:id?view=discussion|news|roster|schedule&sort=top|recent&t=day|week|all&feed=moments
//   → { team, seasonThreads, threads?, news? } — the team page in one call (DESIGN_NOTES §14).
// `team` carries the record, next game, favourite state, the tracked roster and the
// season's schedule whatever the view; `threads` (discussion) and `news` come with theirs.
import { z } from "zod";
import { api, ApiError, intParam } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { getTeamPage } from "@/lib/queries/teams";
import { listRecentOfficialThreads, listTeamSeasonThreads, listThreadsForTeam } from "@/lib/queries/threads";
import { threadSortSchema, topWindowSchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

const viewSchema = z.enum(["discussion", "news", "roster", "schedule"]).catch("discussion");

export const GET = api(async (request, { params }) => {
  const { teamId: raw } = await params;
  const teamId = raw.toUpperCase();
  const url = new URL(request.url);
  const view = viewSchema.parse(url.searchParams.get("view"));
  const sort = threadSortSchema.parse(url.searchParams.get("sort"));
  const window = topWindowSchema.parse(url.searchParams.get("t"));
  const moments = url.searchParams.get("feed") === "moments";
  const limit = intParam(url, "limit", 50, 100);

  const user = await getCurrentUser();
  const viewerId = user?.id ?? null;
  const team = await getTeamPage(teamId, viewerId);
  if (!team) throw new ApiError(404, "Team not found.");

  const [seasonThreads, threads, news] = await Promise.all([
    listTeamSeasonThreads(teamId, viewerId),
    view === "discussion"
      ? listThreadsForTeam(teamId, moments ? { sort: "recent", window, viewerId, limit, kind: "MOMENT" } : { sort, window, viewerId, limit })
      : Promise.resolve(undefined),
    view === "news" ? listRecentOfficialThreads({ viewerId, limit, teamId }) : Promise.resolve(undefined),
  ]);
  return Response.json({ team, seasonThreads, ...(threads ? { threads: { sort: moments ? "recent" : sort, window, moments, items: threads } } : {}), ...(news ? { news } : {}) });
});
