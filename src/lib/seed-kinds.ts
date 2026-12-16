// What kind of thing a system-seeded thread is, read off its seedKey prefix (Thread has no
// separate "kind" column — the builders in src/lib/sync/seeds.ts encode it in the key).
// Client-safe: drives the flair pill on every thread row and the homepage News & Injury
// feed. Tested in seed-kinds.test.ts.

export type SeedKind = "injury" | "injury-cleared" | "team" | "team-season" | "news" | "trending" | "intro";

const PREFIXES: [string, SeedKind][] = [
  ["injury-cleared:", "injury-cleared"], // before "injury:" — it's the longer prefix
  ["injury:", "injury"],
  ["team-season:", "team-season"], // a team page's standing thread for one season (DESIGN_NOTES §14)
  ["team:", "team"],
  ["espn:", "news"],
  ["trending-add:", "trending"],
  ["intro:", "intro"],
];

export function seedKind(seedKey: string | null | undefined): SeedKind | null {
  if (!seedKey) return null;
  return PREFIXES.find(([prefix]) => seedKey.startsWith(prefix))?.[1] ?? null;
}

/**
 * An official post's title, cut down for a row that already shows the player's name:
 * "Injury report: Tony Pollard listed as Questionable (Finger)" → "Listed as Questionable (Finger)",
 * "Tank Dell is off the injury report" → "Off the injury report". A headline that doesn't
 * start with his name comes back as it is.
 */
export function playerUpdateLine(title: string, playerName: string): string {
  const text = title.replace(/^Injury report:\s*/, "");
  if (!text.startsWith(`${playerName} `)) return text;
  const rest = text.slice(playerName.length + 1).replace(/^is /, "");
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/**
 * The kinds that report something that happened to a player — an injury designation, a
 * clearance, a team change, a headline. The intro thread and the "most added" stat blurb
 * are seeded too, but they aren't news. Used by the News & Injury feed.
 */
export const OFFICIAL_KINDS: readonly SeedKind[] = ["injury", "injury-cleared", "team", "news"];
export const OFFICIAL_SEED_PREFIXES: readonly string[] = PREFIXES.filter(([, kind]) =>
  OFFICIAL_KINDS.includes(kind),
).map(([prefix]) => prefix);

export type SeedFlair = {
  /** Pill text. Official kinds carry the word so it reads as "from the feeds, not a user". */
  label: string;
  icon: string;
  /** Tailwind classes from the design tokens in globals.css — no raw colours. */
  className: string;
  official: boolean;
};

export const SEED_FLAIR: Record<SeedKind, SeedFlair> = {
  injury: { label: "Official · Injury", icon: "🩹", className: "bg-danger/10 text-danger", official: true },
  "injury-cleared": { label: "Official · Cleared", icon: "✅", className: "bg-accent-soft text-accent", official: true },
  team: { label: "Official · Team change", icon: "🔁", className: "bg-down/10 text-down", official: true },
  "team-season": { label: "Season thread", icon: "🏟️", className: "bg-hover text-muted", official: false },
  news: { label: "Official · News", icon: "📰", className: "bg-up/10 text-up", official: true },
  trending: { label: "Trending", icon: "🔥", className: "bg-accent-soft text-accent", official: false },
  intro: { label: "Discussion", icon: "💬", className: "bg-hover text-muted", official: false },
};
