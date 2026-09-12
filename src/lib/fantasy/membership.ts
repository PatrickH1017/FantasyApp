// Who can join a league, and how an invitee typed by the commissioner is understood.
// Pure; tested. The database checks live in src/lib/fantasy/service.ts.

import { toNameKey } from "@/lib/validation";
import type { ScoringRules } from "@/lib/fantasy/scoring";

export type Capacity = { teamCount: number; unclaimed: number; maxTeams: number };

/** Spots a newcomer could take: franchises nobody owns, plus room to create new ones. */
export function openSpots(c: Capacity): number {
  return c.unclaimed + Math.max(0, c.maxTeams - c.teamCount);
}

export function hasRoom(c: Capacity): boolean {
  return openSpots(c) > 0;
}

export type JoinRoute = "member" | "public" | "invited" | "code" | null;

/**
 * Why this person may join (or "member" if they already have): a public league with
 * room, a targeted invite, or a valid invite code. Null = can't.
 */
export function joinRoute(input: {
  isMember: boolean;
  isPublic: boolean;
  capacity: Capacity;
  invited: boolean;
  codeMatches: boolean;
}): JoinRoute {
  if (input.isMember) return "member";
  if (!hasRoom(input.capacity)) return null;
  if (input.invited) return "invited";
  if (input.codeMatches) return "code";
  if (input.isPublic) return "public";
  return null;
}

/** "mike@example.com" → by email; "Fantasy Mike" → by display name (via nameKey). */
export function resolveInvitee(who: string): { email: string } | { nameKey: string } | null {
  const trimmed = who.trim();
  if (!trimmed) return null;
  if (trimmed.includes("@")) return { email: trimmed.toLowerCase() };
  const nameKey = toNameKey(trimmed);
  return nameKey ? { nameKey } : null;
}

/** Human label for a league's scoring, from its reception value. */
export function scoringLabel(rules: ScoringRules): string {
  const r = rules.reception ?? 0;
  if (r === 0) return "Standard";
  if (r === 0.5) return "Half PPR";
  if (r === 1) return "PPR";
  return `${r} per reception`;
}
