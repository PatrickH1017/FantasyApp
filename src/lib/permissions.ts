// Who may do what. Client-safe (pure functions) so buttons and Server Actions share one
// definition — but the Server Action check is the one that counts.

/** Effective role. ADMIN is derived from ADMIN_EMAIL, never stored. */
export type Role = "USER" | "MODERATOR" | "ADMIN";

export type Actor = { id: string; role: Role } | null;

export function isAdmin(actor: Actor): boolean {
  return actor?.role === "ADMIN";
}

/** Moderators and the admin. */
export function canModerate(actor: Actor): boolean {
  return actor?.role === "MODERATOR" || actor?.role === "ADMIN";
}

/** Delete a thread or comment: its author, or anyone who can moderate. */
export function canDelete(actor: Actor, authorId: string | null): boolean {
  if (!actor) return false;
  return canModerate(actor) || (authorId !== null && authorId === actor.id);
}

/** Only the admin changes roles, and never their own. */
export function canChangeRole(actor: Actor, targetId: string): boolean {
  return isAdmin(actor) && actor!.id !== targetId;
}

export const ROLE_LABEL: Record<Role, string | null> = {
  USER: null,
  MODERATOR: "mod",
  ADMIN: "admin",
};

/**
 * Suspend / reinstate an account: moderators and the admin, never themselves, never the
 * admin, and only the admin can act on a moderator.
 */
export function canBan(actor: Actor, target: { id: string; role: Role }): boolean {
  if (!canModerate(actor) || actor!.id === target.id) return false;
  if (target.role === "ADMIN") return false;
  if (target.role === "MODERATOR") return isAdmin(actor);
  return true;
}
