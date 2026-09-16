"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export type FavoriteTeamResult =
  | { ok: true; favorite: boolean; favoriteCount: number }
  | { ok: false; error: "unauthorized" | "not_found" };

/** Add an NFL team to your favourites, or take it off. Uncapped — see DESIGN_NOTES §14. */
export async function toggleFavoriteTeam(teamId: string): Promise<FavoriteTeamResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "unauthorized" };

  const team = await prisma.team.findUnique({ where: { id: teamId }, select: { id: true } });
  if (!team) return { ok: false, error: "not_found" };

  const key = { userId_teamId: { userId: user.id, teamId } };
  const favorite = await prisma.$transaction(async (tx) => {
    const existing = await tx.favoriteTeam.findUnique({ where: key, select: { teamId: true } });
    if (existing) {
      await tx.favoriteTeam.delete({ where: key });
      return false;
    }
    await tx.favoriteTeam.create({ data: { userId: user.id, teamId } });
    return true;
  });
  const favoriteCount = await prisma.favoriteTeam.count({ where: { teamId } });

  revalidatePath(`/teams/${teamId}`);
  revalidatePath("/teams");
  revalidatePath(`/u/${user.id}`);
  return { ok: true, favorite, favoriteCount };
}
