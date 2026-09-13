// Who may do what. Client-safe (pure functions) so buttons and Server Actions share one
// definition — but the Server Action check is the one that counts.

/** Effective role. ADMIN is derived from ADMIN_EMAIL, never stored. */
export type Role = "USER" | "MODERATOR" | "TRUSTED" | "ADMIN";

export type Actor = { id: string; role: Role } | null;

/**
 * The ladder. Nearly every rule below is "outrank the person you're acting on", so adding
 * a rung here is most of the work of adding a role: "view as" and suspension follow from
 * it without a line of their own.
 */
const ROLE_RANK: Record<Role, number> = { USER: 0, MODERATOR: 1, TRUSTED: 2, ADMIN: 3 };

const rank = (actor: Actor): number => (actor ? ROLE_RANK[actor.role] : -1);

export function isAdmin(actor: Actor): boolean {
  return actor?.role === "ADMIN";
}

/** Moderators, trusted members, and admins. */
export function canModerate(actor: Actor): boolean {
  return rank(actor) >= ROLE_RANK.MODERATOR;
}

/** Delete a thread or comment: its author, or anyone who can moderate. */
export function canDelete(actor: Actor, authorId: string | null): boolean {
  if (!actor) return false;
  return canModerate(actor) || (authorId !== null && authorId === actor.id);
}

/**
 * Move an account to another role. An admin may set anything below admin; a trusted member
 * may only make and unmake moderators — the rung they sit on is handed out in person, not
 * from the app. Nobody changes their own role, and ADMIN is never stored, so it can't be
 * granted or taken away here at all.
 */
export function canSetRole(actor: Actor, target: { id: string; role: Role }, next: Role): boolean {
  if (!actor || actor.id === target.id) return false;
  if (next === "ADMIN" || target.role === "ADMIN") return false;
  if (isAdmin(actor)) return true;
  if (actor.role === "TRUSTED") return target.role !== "TRUSTED" && next !== "TRUSTED";
  return false;
}

/** The roles this actor may put that account into — what a role picker should offer. */
export function assignableRoles(actor: Actor, target: { id: string; role: Role }): Role[] {
  return (["USER", "MODERATOR", "TRUSTED"] as Role[]).filter((next) => canSetRole(actor, target, next));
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

/** The roles someone may preview the site as (none for a plain user). */
export function viewableRoles(actual: Role): Role[] {
  return (["TRUSTED", "MODERATOR", "USER"] as Role[]).filter((r) => canViewAs(actual, r));
}

export function isRole(value: unknown): value is Role {
  return value === "USER" || value === "MODERATOR" || value === "TRUSTED" || value === "ADMIN";
}
