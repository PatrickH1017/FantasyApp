// Marks a person carries next to their name, and who may hand them out.
//
// These are deliberately *not* roles: an analyst has no more power than anyone else, and
// a celebrity can't delete a comment. They say "this account is who it says it is, and
// knows what it's talking about" — so they live in UserBadge (the same table as awards like
// "🏆 Called it 2026") rather than in UserRole, and granting one gives away nothing.

import { isAdmin, type Actor } from "@/lib/permissions";

export type StaffBadgeId = "analyst" | "celebrity";

export type StaffBadge = {
  id: StaffBadgeId;
  /** The word shown beside the mark. A check means one thing whoever is wearing it. */
  label: string;
  /** What the grant button calls it — the distinction matters to whoever hands it out. */
  adminLabel: string;
  /** One line on the profile, so the mark means something to a stranger. */
  description: string;
};

export const STAFF_BADGES: Record<StaffBadgeId, StaffBadge> = {
  analyst: {
    id: "analyst",
    label: "Analyst",
    adminLabel: "Analyst",
    description: "Writes the kind of analysis this place is for.",
  },
  celebrity: {
    id: "celebrity",
    label: "Verified",
    adminLabel: "Verified",
    description: "Confirmed to be who they say they are — a public figure, or someone whose name is worth protecting.",
  },
};

export const STAFF_BADGE_IDS = Object.keys(STAFF_BADGES) as StaffBadgeId[];

export function isStaffBadge(value: unknown): value is StaffBadgeId {
  return typeof value === "string" && value in STAFF_BADGES;
}

/**
 * Who hands these out: admins and trusted members. It's a claim about a person's identity,
 * so it stays with the people the owner vetted personally — a moderator's job is removing
 * things, not vouching for who someone is.
 */
export function canGrantBadge(actor: Actor): boolean {
  return isAdmin(actor) || actor?.role === "TRUSTED";
}
