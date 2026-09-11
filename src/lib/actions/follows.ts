"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";

export type FollowResult =
  | { ok: true; following: boolean; followerCount: number }
  | { ok: false; error: "unauthorized" | "self" | "not_found" };

/** Follow if not following, unfollow if already following. */
export async function toggleFollow(targetUserId: string): Promise<FollowResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "unauthorized" };
  if (user.id === targetUserId) return { ok: false, error: "self" };

  const target = await prisma.user.findUnique({ where: { id: targetUserId }, select: { id: true } });
  if (!target) return { ok: false, error: "not_found" };

  const key = { followerId_followingId: { followerId: user.id, followingId: targetUserId } };

  const following = await prisma.$transaction(async (tx) => {
    const existing = await tx.follow.findUnique({ where: key, select: { followerId: true } });
    if (existing) {
      await tx.follow.delete({ where: key });
      return false;
    }
    await tx.follow.create({ data: { followerId: user.id, followingId: targetUserId } });
    return true;
  });

  const followerCount = await prisma.follow.count({ where: { followingId: targetUserId } });

  revalidatePath(`/u/${targetUserId}`);
  revalidatePath(`/u/${user.id}`);
  revalidatePath("/");
  return { ok: true, following, followerCount };
}
