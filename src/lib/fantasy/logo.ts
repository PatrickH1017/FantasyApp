// Franchise badges: an emoji on a coloured disc. No uploads and no storage — a team picks
// from these sets, and until it does it gets a stable one derived from its name, so every
// team has a look from the moment it exists. Pure; tested.

export const TEAM_LOGOS = ["🏈", "🔥", "⚡", "🐐", "👑", "💀", "🦈", "🐉", "🦅", "🐻", "🐺", "🦁", "🚀", "⚓", "🌪️", "🍀", "🎯", "🧊", "🌮", "🤖"] as const;

/** Token names, so the discs follow the theme instead of hard-coded hexes. */
export const TEAM_COLORS = ["accent", "up", "down", "danger", "muted"] as const;

export type TeamLogo = (typeof TEAM_LOGOS)[number];
export type TeamColor = (typeof TEAM_COLORS)[number];

export function isTeamLogo(value: unknown): value is TeamLogo {
  return typeof value === "string" && (TEAM_LOGOS as readonly string[]).includes(value);
}
export function isTeamColor(value: unknown): value is TeamColor {
  return typeof value === "string" && (TEAM_COLORS as readonly string[]).includes(value);
}

/** Stable hash so a name always lands on the same badge (FNV-1a). */
function hash(name: string): number {
  let h = 0x811c9dc5;
  for (const ch of name.toLowerCase()) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** What to draw for a team: its chosen badge, else one derived from the name. */
export function teamBadge(team: { name: string; logo?: string | null; logoColor?: string | null }): { logo: TeamLogo; color: TeamColor } {
  const h = hash(team.name);
  return {
    logo: isTeamLogo(team.logo) ? team.logo : TEAM_LOGOS[h % TEAM_LOGOS.length],
    color: isTeamColor(team.logoColor) ? team.logoColor : TEAM_COLORS[(h >>> 8) % TEAM_COLORS.length],
  };
}

/** Tailwind classes for a colour token — kept here so the class strings survive Tailwind's scan. */
export const COLOR_CLASS: Record<TeamColor, string> = {
  accent: "bg-accent-soft text-accent",
  up: "bg-up/15 text-up",
  down: "bg-down/15 text-down",
  danger: "bg-danger/15 text-danger",
  muted: "bg-hover text-muted",
};
