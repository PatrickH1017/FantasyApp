// Client-safe bits of search: the config, and team matching (the 32 teams are static data,
// so neither the header dropdown nor the results page needs the database for them). The
// query module itself is server-only.

import { TEAMS, teamFullName, teamLogoUrl, type TeamInfo } from "@/lib/teams";

/** Shorter than this and search doesn't run — one letter matches everyone. */
export const SEARCH_MIN = 2;
/** Longest term a search runs; anything past it is dropped, not rejected. */
export const SEARCH_MAX = 80;

export type TeamMatch = { id: string; name: string; nickname: string; logoUrl: string };

/** Teams whose code, city, nickname or full name contains the term — "kc", "chiefs", "kansas". */
export function matchTeams(q: string, limit = 3): TeamMatch[] {
  const term = q.trim().toLowerCase();
  if (term.length < SEARCH_MIN) return [];
  const hit = (t: TeamInfo) =>
    t.id.toLowerCase() === term || t.nickname.toLowerCase().includes(term) || t.city.toLowerCase().includes(term) || teamFullName(t).toLowerCase().includes(term);
  return TEAMS.filter(hit)
    .slice(0, limit)
    .map((t) => ({ id: t.id, name: teamFullName(t), nickname: t.nickname, logoUrl: teamLogoUrl(t.id) }));
}
