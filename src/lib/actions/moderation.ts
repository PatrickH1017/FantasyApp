"use server";

// Deleting content and granting moderator status. Every check happens here, against the
// session — the buttons in the UI are only a convenience.

import { revalidatePath } from "next/cache";
import { threadParentPath, threadPath } from "@/lib/thread-path";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, resolveRole } from "@/lib/auth";
import { canBan, canDelete, canSetRole, isRole, type Role } from "@/lib/permissions";
import { canGrantBadge, isStaffBadge, STAFF_BADGES } from "@/lib/badges";

export type ModerationResult = { ok: true } | { ok: false; error: string };

/**
 * Delete a thread (votes, comments, and notifications cascade). From the thread page pass
 * `{ redirect: true }` to land on the player page; from a list, leave it and refresh.
 */
export async function deleteThread(
  threadId: string,
  opts: { redirect?: boolean } = {},
): Promise<ModerationResult> {
  const user = await getCurrentUser();
  const thread = await prisma.thread.findUnique({
    where: { id: threadId },
    select: { id: true, playerId: true, authorId: true, players: { select: { playerId: true } } },
  });
  if (!thread) return { ok: false, error: "That thread is already gone." };
  if (!canDelete(user, thread.authorId)) return { ok: false, error: "You can't delete that." };

  await prisma.thread.delete({ where: { id: threadId } });

  for (const t of thread.players) revalidatePath(`/players/${t.playerId}`);
  revalidatePath("/");
  if (opts.redirect) redirect(threadParentPath(thread));
  return { ok: true };
}

export async function deleteComment(commentId: string): Promise<ModerationResult> {
  const user = await getCurrentUser();
  const comment = await prisma.comment.findUnique({
    where: { id: commentId },
    select: { id: true, authorId: true, thread: { select: { id: true, playerId: true } } },
  });
  if (!comment) return { ok: false, error: "That comment is already gone." };
  if (!canDelete(user, comment.authorId)) return { ok: false, error: "You can't delete that." };

  await prisma.comment.delete({ where: { id: commentId } });

  revalidatePath(threadPath(comment.thread));
  revalidatePath(`/players/${comment.thread.playerId}`);
  return { ok: true };
}

/**
 * Move an account between the stored roles. An admin may set any of them; a trusted member
 * may only make and unmake moderators. ADMIN isn't a stored role, so it can't be set here
 * at all — permissions.ts refuses it.
 */
export async function setUserRole(userId: string, next: Role): Promise<ModerationResult> {
  const user = await getCurrentUser();
  if (!isRole(next)) return { ok: false, error: "That isn't a role." };

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, role: true } });
  if (!target) return { ok: false, error: "User not found." };
  if (!canSetRole(user, { id: target.id, role: resolveRole(target) }, next)) {
    return { ok: false, error: "You can't change that account's role." };
  }
  if (next === "ADMIN") return { ok: false, error: "Admins come from the ADMIN_EMAIL setting." };

  await prisma.user.update({ where: { id: userId }, data: { role: next } });
  revalidatePath(`/u/${userId}`);
  revalidatePath("/mods/staff");
  return { ok: true };
}

/**
 * Give or take away one of the identity marks (analyst, verified, creator). Admins and
 * trusted members only — see canGrantBadge. Awards earned by playing (League Winner's
 * "Called it") are granted by the bracket job, never here.
 */
export async function setUserBadge(userId: string, badge: string, on: boolean): Promise<ModerationResult> {
  const user = await getCurrentUser();
  if (!canGrantBadge(user)) return { ok: false, error: "Only admins and trusted members hand those out." };
  if (!isStaffBadge(badge)) return { ok: false, error: "That isn't one of the marks." };

  const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
  if (!target) return { ok: false, error: "User not found." };

  if (on) {
    await prisma.userBadge.upsert({
      where: { userId_badge: { userId, badge } },
      // Store the distinguishing name (Celebrity / Creator); what a reader sees comes from
      // STAFF_BADGES, so the two can differ without a migration.
      update: { label: STAFF_BADGES[badge].adminLabel },
      create: { userId, badge, label: STAFF_BADGES[badge].adminLabel },
    });
  } else {
    await prisma.userBadge.deleteMany({ where: { userId, badge } });
  }
  revalidatePath(`/u/${userId}`);
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Suspend or reinstate an account. Suspended users can still read but are signed out
 * everywhere, can't sign back in, and can't post, vote, or pick. Their content stays.
 */
export async function setBanned(userId: string, banned: boolean): Promise<ModerationResult> {
  const user = await getCurrentUser();
  const target = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true },
  });
  if (!target) return { ok: false, error: "User not found." };
  if (!canBan(user, { id: target.id, role: resolveRole(target) })) {
    return { ok: false, error: "You can't suspend that account." };
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { bannedAt: banned ? new Date() : null } }),
    ...(banned ? [prisma.session.deleteMany({ where: { userId } })] : []),
  ]);
  revalidatePath(`/u/${userId}`);
  return { ok: true };
}
