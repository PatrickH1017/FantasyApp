// Staff pins (DESIGN_NOTES §11): the surfaces a moderator can pin a post to, and the key
// each one is stored under. Client-safe; the query and action build on this.

export type PinScope = { kind: "home" } | { kind: "player"; playerId: string } | { kind: "team"; teamId: string };

/** The StaffPin.key for a surface: "home", "player:<id>", "team:<id>". */
export function pinKey(scope: PinScope): string {
  switch (scope.kind) {
    case "home":
      return "home";
    case "player":
      return `player:${scope.playerId}`;
    case "team":
      return `team:${scope.teamId}`;
  }
}

/** The reverse, for an action that receives the key from a button. Null for anything else. */
export function parsePinKey(key: string): PinScope | null {
  if (key === "home") return { kind: "home" };
  const m = /^(player|team):([A-Za-z0-9_-]{1,64})$/.exec(key);
  if (!m) return null;
  return m[1] === "player" ? { kind: "player", playerId: m[2] } : { kind: "team", teamId: m[2] };
}

/** What the pin button says about the surface. */
export function pinScopeLabel(scope: PinScope): string {
  return scope.kind === "home" ? "the homepage" : scope.kind === "player" ? "this player's page" : "this team's page";
}

/** Where a surface lives, for revalidation after a pin. */
export function pinScopePath(scope: PinScope): string {
  return scope.kind === "home" ? "/" : scope.kind === "player" ? `/players/${scope.playerId}` : `/teams/${scope.teamId}`;
}

/** At most this many pins per surface — a pinned list, not a second feed. */
export const PINS_PER_SURFACE = 3;
