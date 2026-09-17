// Communities (DESIGN_NOTES §11): the pure rules — what a name may be, which names are
// reserved, and how a name becomes a URL slug. Client-safe and tested; the action and the
// API route both validate through here.

import { z } from "zod";
import { TEAMS, teamFullName } from "@/lib/teams";
import { toUsernameKey } from "@/lib/validation";

export const COMMUNITY_NAME_MIN = 3;
export const COMMUNITY_NAME_MAX = 32;
export const COMMUNITY_DESCRIPTION_MAX = 240;

/** Case, spacing and punctuation collapsed — the same key usernames use, so "Home  Run lovers" is "homerunlovers". */
export const communityNameKey = toUsernameKey;

/**
 * Every form an NFL team's name takes — "NYJ", "Jets", "New York Jets" — keyed. A community
 * may not take one (owner decision): the team's own page is that community, and a second
 * "Jets" would be a duplicate namespace. Player names are not reserved; only these 32.
 */
export const RESERVED_NAME_KEYS: ReadonlySet<string> = new Set(
  TEAMS.flatMap((t) => [t.id, t.nickname, teamFullName(t), `${t.city} ${t.nickname}`].map(communityNameKey)),
);

export function isReservedCommunityName(name: string): boolean {
  return RESERVED_NAME_KEYS.has(communityNameKey(name));
}

export const communityNameSchema = z
  .string()
  .trim()
  .min(COMMUNITY_NAME_MIN, `A community name needs at least ${COMMUNITY_NAME_MIN} characters.`)
  .max(COMMUNITY_NAME_MAX, `Keep the name to ${COMMUNITY_NAME_MAX} characters or fewer.`)
  .regex(/^[A-Za-z0-9][A-Za-z0-9 _.\-'&!]*$/, "Use letters, numbers, spaces and _ . - ' & ! only.")
  .refine((name) => communityNameKey(name).length >= 2, "The name needs a couple of letters or digits in it.")
  .refine((name) => !isReservedCommunityName(name), "That's an NFL team — its own page is that community already.");

export const communityInputSchema = z.object({
  name: communityNameSchema,
  description: z.union([z.literal(""), z.string().trim().max(COMMUNITY_DESCRIPTION_MAX, `Keep the description to ${COMMUNITY_DESCRIPTION_MAX} characters or fewer.`)]),
});

/** "Home Run lovers" → "home-run-lovers". Lower-case words joined by dashes; nothing else survives. */
export function communitySlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
