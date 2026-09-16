// Who can join a league, and how an invitee typed by the commissioner is understood.
// Pure; tested. The database checks live in src/lib/fantasy/service.ts.

import { toUsernameKey } from "@/lib/validation";
import type { ScoringRules } from "@/lib/fantasy/scoring";

export type Capacity = { teamCount: number; unclaimed: number; maxTeams: number };

/** Spots a newcomer could take: franchises nobody owns, plus room to create new ones. */
export function openSpots(c: Capacity): number {
  return c.unclaimed + Math.max(0, c.maxTeams - c.teamCount);
}

export function hasRoom(c: Capacity): boolean {
  return openSpots(c) > 0;
}

export type JoinRoute = "member" | "open" | "invited" | "code" | null;

/**
 * Why this person may join (or "member" if they already have): an open-join league with
 * room, a targeted invite, or a valid invite code. Null = can't. Whether the league is
 * *visible* to outsiders (isPublic) is a separate switch and plays no part here.
 */
export function joinRoute(input: {
  isMember: boolean;
  openJoin: boolean;
  capacity: Capacity;
  invited: boolean;
  codeMatches: boolean;
}): JoinRoute {
  if (input.isMember) return "member";
  if (!hasRoom(input.capacity)) return null;
  if (input.invited) return "invited";
  if (input.codeMatches) return "code";
  if (input.openJoin) return "open";
  return null;
}

/** "mike@example.com" → by email; "Fantasy Mike" → by display name (via usernameKey). */
export function resolveInvitee(who: string): { email: string } | { usernameKey: string } | null {
  const trimmed = who.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) return { email: trimmed.toLowerCase() };
  const usernameKey = toUsernameKey(trimmed);
  return usernameKey ? { usernameKey } : null;
}

/** "Public to view · invite only to join" — the two switches in one line. */
export function visibilityLabel(league: { isPublic: boolean; openJoin: boolean }): string {
  return `${league.isPublic ? "Public" : "Private"} to view · ${league.openJoin ? "anyone can join" : "invite only to join"}`;
}

/** Human label for a league's scoring, from its reception value. */
export function scoringLabel(rules: ScoringRules): string {
  const r = rules.reception ?? 0;
  if (r === 0) return "Standard";
  if (r === 0.5) return "Half PPR";
  if (r === 1) return "PPR";
  return `${r} per reception`;
}
