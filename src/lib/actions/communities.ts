"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { createCommunityFor } from "@/lib/services/communities";

export type CommunityFormState = { error?: string; values?: { name: string; description: string } };

/** Start a community from the directory's form. Signed-in members only; the service validates. */
export async function createCommunity(_prev: CommunityFormState, formData: FormData): Promise<CommunityFormState> {
  const values = { name: String(formData.get("name") ?? ""), description: String(formData.get("description") ?? "") };
  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to start a community.", values };
  const result = await createCommunityFor(user, values);
  if (!result.ok) return { error: result.error, values };
  revalidatePath("/communities");
  redirect(`/c/${result.slug}`);
}

export type MembershipResult = { ok: true; joined: boolean; memberCount: number } | { ok: false; error: "unauthorized" | "not_found" };

/** Join a community, or leave it. */
export async function toggleCommunityMembership(communityId: string): Promise<MembershipResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "unauthorized" };
  const community = await prisma.community.findUnique({ where: { id: communityId }, select: { id: true, slug: true } });
  if (!community) return { ok: false, error: "not_found" };
  const key = { communityId_userId: { communityId, userId: user.id } };
  const joined = await prisma.$transaction(async (tx) => {
    const existing = await tx.communityMember.findUnique({ where: key, select: { userId: true } });
    if (existing) {
      await tx.communityMember.delete({ where: key });
      return false;
    }
    await tx.communityMember.create({ data: { communityId, userId: user.id } });
    return true;
  });
  const memberCount = await prisma.communityMember.count({ where: { communityId } });
  revalidatePath(`/c/${community.slug}`);
  revalidatePath("/communities");
  return { ok: true, joined, memberCount };
}
