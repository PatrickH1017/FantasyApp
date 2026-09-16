// PUT /api/v1/teams/:id/favorite (bearer) { favorite: boolean } → { favorite, favoriteCount }
// Idempotent, like /users/:id/follow: the app says what it wants, not "toggle".
import { z } from "zod";
import { api, ApiError, readJson, requireApiUser, unwrap } from "@/lib/api";
import { toggleFavoriteTeam } from "@/lib/actions/teams";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export const PUT = api(async (request, { params }) => {
  const { teamId: raw } = await params;
  const teamId = raw.toUpperCase();
  const user = await requireApiUser();
  const { favorite } = await readJson(request, z.object({ favorite: z.boolean() }));
  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { id: true, _count: { select: { favorites: true } }, favorites: { where: { userId: user.id }, select: { userId: true } } } });
  if (!team) throw new ApiError(404, "Team not found.");
  if ((team.favorites.length > 0) === favorite) {
    return Response.json({ favorite, favoriteCount: team._count.favorites });
  }
  const result = unwrap(await toggleFavoriteTeam(teamId));
  return Response.json({ favorite: result.favorite, favoriteCount: result.favoriteCount });
});
