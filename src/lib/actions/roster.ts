"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { ROSTER_MAX } from "@/lib/roster";

export type RosterToggleResult =
  | { ok: true; onRoster: boolean; rosterSize: number }
  | { ok: false; error: "unauthorized" | "not_found" | "full" };

/** Add the player to my players if absent, remove if present. */
export async function toggleRosterPlayer(playerId: string): Promise<RosterToggleResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "unauthorized" };

  const player = await prisma.player.findUnique({ where: { id: playerId }, select: { id: true } });
  if (!player) return { ok: false, error: "not_found" };

  const key = { userId_playerId: { userId: user.id, playerId } };

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.rosterEntry.findUnique({ where: key, select: { userId: true } });
    if (existing) {
      await tx.rosterEntry.delete({ where: key });
      const rosterSize = await tx.rosterEntry.count({ where: { userId: user.id } });
      return { ok: true as const, onRoster: false, rosterSize };
    }
    const size = await tx.rosterEntry.count({ where: { userId: user.id } });
    if (size >= ROSTER_MAX) return { ok: false as const, error: "full" as const };
    await tx.rosterEntry.create({ data: { userId: user.id, playerId } });
    return { ok: true as const, onRoster: true, rosterSize: size + 1 };
  });

  if (result.ok) {
    revalidatePath("/");
    revalidatePath(`/u/${user.id}`);
    revalidatePath(`/players/${playerId}`);
  }
  return result;
}

export type RosterVisibilityResult =
  | { ok: true; isRosterPublic: boolean }
  | { ok: false; error: "unauthorized" };

export async function setRosterPublic(isPublic: boolean): Promise<RosterVisibilityResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "unauthorized" };

  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { isRosterPublic: Boolean(isPublic) },
    select: { isRosterPublic: true },
  });
  revalidatePath(`/u/${user.id}`);
  return { ok: true, isRosterPublic: updated.isRosterPublic };
}
