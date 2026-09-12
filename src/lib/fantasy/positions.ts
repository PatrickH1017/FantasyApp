// The positions a hosted league rosters. The site at large (homepage list, watchlists)
// still tracks skill positions only — see POSITIONS in src/lib/teams.ts; kickers and
// defenses exist for the draft pool and lineups.

export const FANTASY_POSITIONS = ["QB", "RB", "WR", "TE", "K", "DEF"] as const;
export type FantasyPosition = (typeof FANTASY_POSITIONS)[number];

/** How a position reads on screen ("D/ST" for a team defense). */
export const POSITION_LABELS: Record<string, string> = { QB: "QB", RB: "RB", WR: "WR", TE: "TE", K: "K", DEF: "D/ST" };

export function positionLabel(position: string): string {
  return POSITION_LABELS[position] ?? position;
}

/** Lineup order. */
export const POSITION_ORDER: Record<string, number> = { QB: 0, RB: 1, WR: 2, TE: 3, K: 4, DEF: 5 };

/** Drafted last by every sane autopilot; never a "best available" over a skill player. */
export function isLatePosition(position: string): boolean {
  return position === "K" || position === "DEF";
}
