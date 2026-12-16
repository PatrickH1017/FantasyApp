// Client for Sleeper's public API (api.sleeper.app) — no key required.
// Docs: https://docs.sleeper.com/
//
// Sleeper explicitly asks callers not to hit /players/nfl more than once a day —
// it's a ~5MB dump of every player, meant to be cached, not polled. The trending
// endpoints are small and fine to poll hourly.

const BASE_URL = "https://api.sleeper.app/v1";
const CDN_URL = "https://sleepercdn.com/content/nfl/players/thumb";

/** The subset of Sleeper's player record that WaiverTag reads. */
export type SleeperPlayer = {
  player_id: string;
  /** Null for team defenses, which only carry first_name ("Houston") + last_name ("Texans"). */
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  search_full_name: string | null;
  team: string | null;
  position: string | null;
  fantasy_positions: string[] | null;
  number: number | null;
  age: number | null;
  years_exp: number | null;
  depth_chart_order: number | null;
  search_rank: number | null;
  espn_id: number | string | null;
  /** SportsDataIO PlayerID — Sleeper carries it under its old name. */
  fantasy_data_id: number | null;
  /** Roster status: "Active", "Inactive", "Injured Reserve", ... */
  status: string | null;
  /** "Questionable" | "Doubtful" | "Out" | "IR" | "PUP" | "Sus" | "NA" | "DNR" | null */
  injury_status: string | null;
  injury_body_part: string | null;
  injury_notes: string | null;
  /** Epoch milliseconds of the last injury/news edit. */
  news_updated: number | null;
  active: boolean | null;
};

export type SleeperPlayerMap = Record<string, SleeperPlayer>;

export async function fetchAllPlayers(): Promise<SleeperPlayerMap> {
  const res = await fetch(`${BASE_URL}/players/nfl`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Sleeper players fetch failed: ${res.status}`);
  }
  return res.json();
}

export type TrendingPlayer = {
  player_id: string;
  count: number;
};

export async function fetchTrending(
  type: "add" | "drop",
  lookbackHours = 24,
  limit = 25,
): Promise<TrendingPlayer[]> {
  const res = await fetch(
    `${BASE_URL}/players/nfl/trending/${type}?lookback_hours=${lookbackHours}&limit=${limit}`,
    { cache: "no-store" },
  );
  if (!res.ok) {
    throw new Error(`Sleeper trending fetch failed: ${res.status}`);
  }
  return res.json();
}

/**
 * Each player's rank at his position in PPR points for one regular season, by player id
 * (1 = the top-scoring RB, QB, ...). The stats endpoint isn't in Sleeper's docs, so callers
 * treat a failure as "no ranks today".
 */
export async function fetchPositionRanks(season: number): Promise<Record<string, number>> {
  const res = await fetch(`${BASE_URL}/stats/nfl/regular/${season}`, {
    cache: "no-store",
    signal: AbortSignal.timeout(4000),
  });
  if (!res.ok) {
    throw new Error(`Sleeper stats fetch failed: ${res.status}`);
  }
  return parsePositionRanks(await res.json());
}

/** The ranks out of Sleeper's season stats. Players with no games or no rank are left out. */
export function parsePositionRanks(stats: unknown): Record<string, number> {
  const ranks: Record<string, number> = {};
  if (typeof stats !== "object" || stats === null) return ranks;
  for (const [id, line] of Object.entries(stats as Record<string, { gp?: number; pos_rank_ppr?: number } | null>)) {
    const rank = line?.pos_rank_ppr;
    if (line?.gp && typeof rank === "number" && rank >= 1 && rank < 999) ranks[id] = rank;
  }
  return ranks;
}

/** Headshot thumbnail. Returns 403 for players without one — render a fallback on error. */
export function sleeperPhotoUrl(playerId: string): string {
  return `${CDN_URL}/${playerId}.jpg`;
}

/** Team logo, for defenses (their player_id is the team abbreviation). */
export function sleeperTeamLogoUrl(team: string): string {
  return `https://sleepercdn.com/images/team_logos/nfl/${team.toLowerCase()}.png`;
}

/** Sleeper's search_rank uses a huge sentinel for "unranked"; treat those as unranked. */
export function normalizeSearchRank(rank: number | null | undefined): number | null {
  if (rank == null || !Number.isFinite(rank) || rank >= 9_999_999) return null;
  return rank;
}
