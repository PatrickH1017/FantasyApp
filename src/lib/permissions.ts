// Who may do what. Client-safe (pure functions) so buttons and Server Actions share one
// definition — but the Server Action check is the one that counts.

/** Effective role. ADMIN is derived from ADMIN_EMAIL, never stored. */
export type Role = "USER" | "MODERATOR" | "TRUSTED" | "ADMIN";

export type Actor = { id: string; role: Role } | null;

/**
 * The ladder. Nearly every rule below is "outrank the person you're acting on", so adding
 * a rung here is most of the work of adding a role: "view as" and suspension follow from
 * it without a line of their own.
 *
 * Trusted sits one rung above a plain user and *below* a moderator: it is strictly for
 * seeing features in development that want feedback before they open to everyone
 * (`canPreview`), not a moderation tier — no mod room, no pins, no suspending, no roles
 * (the owner's definition, 2026-09-17). A trusted member pins on their own profile like
 * any author, nowhere else.
 */
const ROLE_RANK: Record<Role, number> = { USER: 0, TRUSTED: 1, MODERATOR: 2, ADMIN: 3 };

const rank = (actor: Actor): number => (actor ? ROLE_RANK[actor.role] : -1);

export function isAdmin(actor: Actor): boolean {
  return actor?.role === "ADMIN";
}

/** Moderators and admins: the mod room, staff pins, deleting and suspending. */
export function canModerate(actor: Actor): boolean {
  return rank(actor) >= ROLE_RANK.MODERATOR;
}

/**
 * See a feature that is still in development: trusted members and up. The gate for
 * anything the owner wants feedback on before it opens to everyone. (Fantasy hosting stays
 * a staff preview — `fantasy/gate.ts` — until the owner says otherwise.)
 */
export function canPreview(actor: Actor): boolean {
  return rank(actor) >= ROLE_RANK.TRUSTED;
}

/** Delete a thread or comment: its author, or anyone who can moderate. */
export function canDelete(actor: Actor, authorId: string | null): boolean {
  if (!actor) return false;
  return canModerate(actor) || (authorId !== null && authorId === actor.id);
}

/**
 * Move an account to another role: the admin only, to anything below admin. Nobody changes
 * their own role, and ADMIN is never stored, so it can't be granted or taken away here at all.
 */
export function canSetRole(actor: Actor, target: { id: string; role: Role }, next: Role): boolean {
  if (!actor || actor.id === target.id) return false;
  if (next === "ADMIN" || target.role === "ADMIN") return false;
  return isAdmin(actor);
}

/** The roles this actor may put that account into, up the ladder — what a role picker should offer. */
export function assignableRoles(actor: Actor, target: { id: string; role: Role }): Role[] {
  return (["USER", "TRUSTED", "MODERATOR"] as Role[]).filter((next) => canSetRole(actor, target, next));
}

/** Can this actor change that account's role at all? */
export function canChangeRole(actor: Actor, target: { id: string; role: Role }): boolean {
  return assignableRoles(actor, target).length > 0;
}

export const ROLE_LABEL: Record<Role, string | null> = {
  USER: null,
  MODERATOR: "mod",
  TRUSTED: "trusted",
  ADMIN: "admin",
};

/**
 * Suspend / reinstate an account: anyone who can moderate, acting on someone strictly
 * below them. So a moderator handles users, a trusted member can also handle moderators,
 * and nobody can touch an admin or themselves.
 */
export function canBan(actor: Actor, target: { id: string; role: Role }): boolean {
  if (!canModerate(actor) || actor!.id === target.id) return false;
  return ROLE_RANK[target.role] < rank(actor);
}

/** True when `lower` is a strictly less-privileged role than `actual` — what "view as" allows. */
export function canViewAs(actual: Role, lower: Role): boolean {
  return ROLE_RANK[lower] < ROLE_RANK[actual];
}

/** The roles someone may preview the site as (none for a plain user), down the ladder. */
export function viewableRoles(actual: Role): Role[] {
  return (["MODERATOR", "TRUSTED", "USER"] as Role[]).filter((r) => canViewAs(actual, r));
}

export function isRole(value: unknown): value is Role {
  return value === "USER" || value === "MODERATOR" || value === "TRUSTED" || value === "ADMIN";
}
