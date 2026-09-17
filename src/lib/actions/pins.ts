"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUser } from "@/lib/auth";
import { canModerate } from "@/lib/permissions";
import { parsePinKey, pinScopePath, PINS_PER_SURFACE } from "@/lib/pins";
import { prisma } from "@/lib/prisma";

export type StaffPinResult = { ok: true; pinned: boolean } | { ok: false; error: string };

/**
 * Pin a post to a surface, or take it down (DESIGN_NOTES §11). Moderators and the admin
 * only; the button is a convenience, the check is here. A surface holds a few pins at
 * most, so the list stays a list and never becomes a second feed.
 */
export async function toggleStaffPin(threadId: string, key: string): Promise<StaffPinResult> {
  const user = await getCurrentUser();
  if (!canModerate(user)) return { ok: false, error: "Only moderators can pin posts." };
  const scope = parsePinKey(key);
  if (!scope) return { ok: false, error: "That isn't somewhere a post can be pinned." };

  const where = { threadId_key: { threadId, key } };
  const existing = await prisma.staffPin.findUnique({ where, select: { threadId: true } });
  if (existing) {
    await prisma.staffPin.delete({ where });
  } else {
    const thread = await prisma.thread.findUnique({ where: { id: threadId }, select: { id: true } });
    if (!thread) return { ok: false, error: "That post no longer exists." };
    const count = await prisma.staffPin.count({ where: { key } });
    if (count >= PINS_PER_SURFACE) return { ok: false, error: `That page already has ${PINS_PER_SURFACE} pins — unpin one first.` };
    await prisma.staffPin.create({
      data: {
        threadId,
        key,
        playerId: scope.kind === "player" ? scope.playerId : null,
        teamId: scope.kind === "team" ? scope.teamId : null,
        pinnedById: user!.id,
      },
    });
  }
  revalidatePath(pinScopePath(scope));
  return { ok: true, pinned: !existing };
}
