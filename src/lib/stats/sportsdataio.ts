// SportsDataIO, the stats feed on trial: fetching an NFL week's player and team-defense
// lines and mapping them onto the PlayerWeekStat shape. The mapping is pure and tested;
// the fetches are thin. No `server-only` (the CLI script runs this too).
//
// Two things learned from the trial and baked in here:
// - Sleeper's `fantasy_data_id` is SportsDataIO's `PlayerID` (Player.sportsDataId), so
//   players join by id; defenses join by team abbreviation, which both sides spell alike.
// - A free-trial key returns scrambled numbers ("PassingTouchdowns: 2.7"). isScrambled()
//   spots that, and the importer stores such rows as simulated, never as real.

import type { StatRow } from "@/lib/fantasy/scoring";

const BASE_URL = "https://api.sportsdata.io/v3/nfl";

/** The fields read from /stats/json/PlayerGameStatsByWeek. */
export type FeedPlayerGame = {
  PlayerID: number;
  Name: string;
  Team: string | null;
  Position: string;
  Played: number;
  PassingYards: number;
  PassingTouchdowns: number;
  PassingInterceptions: number;
  RushingYards: number;
  RushingTouchdowns: number;
  Receptions: number;
  ReceivingYards: number;
  ReceivingTouchdowns: number;
  FumblesLost: number;
  TwoPointConversionPasses: number;
  TwoPointConversionRuns: number;
  TwoPointConversionReceptions: number;
  FieldGoalsMade0to19: number;
  FieldGoalsMade20to29: number;
  FieldGoalsMade30to39: number;
  FieldGoalsMade40to49: number;
  FieldGoalsMade50Plus: number;
  FieldGoalsAttempted: number;
  FieldGoalsMade: number;
  ExtraPointsMade: number;
  IsGameOver: boolean;
};

/** The fields read from /stats/json/FantasyDefenseByGame. */
export type FeedDefenseGame = {
  Team: string;
  PointsAllowed: number;
  Sacks: number;
  Interceptions: number;
  FumblesRecovered: number;
  DefensiveTouchdowns: number;
  SpecialTeamsTouchdowns: number;
  Safeties: number;
  BlockedKicks: number;
  IsGameOver: boolean;
};

/** The fields read from /scores/json/ScoresByWeek — the week's schedule and which games are done. */
export type FeedGame = { GameKey: string; IsOver: boolean; HasStarted: boolean; HomeTeam: string; AwayTeam: string };

/** Positions whose lines matter to a fantasy roster; the feed also lists every LB and CB. */
export const FEED_POSITIONS = new Set(["QB", "RB", "WR", "TE", "K"]);

/** "2026REG" — the regular season; fantasy playoffs are still regular-season NFL weeks. */
export function apiSeason(year: number): string {
  return `${year}REG`;
}

async function get<T>(path: string, key: string): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, { headers: { "Ocp-Apim-Subscription-Key": key }, cache: "no-store" });
  if (!res.ok) throw new Error(`SportsDataIO ${res.status} for ${path}`);
  return (await res.json()) as T;
}

export function fetchPlayerGames(year: number, week: number, key: string): Promise<FeedPlayerGame[]> {
  return get(`/stats/json/PlayerGameStatsByWeek/${apiSeason(year)}/${week}`, key);
}

export function fetchDefenseGames(year: number, week: number, key: string): Promise<FeedDefenseGame[]> {
  return get(`/stats/json/FantasyDefenseByGame/${apiSeason(year)}/${week}`, key);
}

export function fetchWeekGames(year: number, week: number, key: string): Promise<FeedGame[]> {
  return get(`/scores/json/ScoresByWeek/${apiSeason(year)}/${week}`, key);
}

const r = (n: number | null | undefined) => Math.max(0, Math.round(n ?? 0));

/** A player's game → the columns PlayerWeekStat stores. */
export function mapPlayerGame(g: FeedPlayerGame): StatRow {
  const fgMade = r(g.FieldGoalsMade0to19) + r(g.FieldGoalsMade20to29) + r(g.FieldGoalsMade30to39) + r(g.FieldGoalsMade40to49) + r(g.FieldGoalsMade50Plus);
  return {
    passingYards: r(g.PassingYards),
    passingTds: r(g.PassingTouchdowns),
    interceptions: r(g.PassingInterceptions),
    rushingYards: r(g.RushingYards),
    rushingTds: r(g.RushingTouchdowns),
    receptions: r(g.Receptions),
    receivingYards: r(g.ReceivingYards),
    receivingTds: r(g.ReceivingTouchdowns),
    fumblesLost: r(g.FumblesLost),
    twoPointConversions: r(g.TwoPointConversionPasses) + r(g.TwoPointConversionRuns) + r(g.TwoPointConversionReceptions),
    fgMadeShort: r(g.FieldGoalsMade0to19) + r(g.FieldGoalsMade20to29) + r(g.FieldGoalsMade30to39),
    fgMadeMid: r(g.FieldGoalsMade40to49),
    fgMadeLong: r(g.FieldGoalsMade50Plus),
    fgMissed: Math.max(0, r(g.FieldGoalsAttempted) - fgMade),
    xpMade: r(g.ExtraPointsMade),
    sacks: 0,
    defInterceptions: 0,
    fumbleRecoveries: 0,
    defTds: 0,
    safeties: 0,
    blockedKicks: 0,
    pointsAllowed: null,
  };
}

/** A team defense's game → the same columns (offense zeroed). */
export function mapDefenseGame(g: FeedDefenseGame): StatRow {
  return {
    passingYards: 0,
    passingTds: 0,
    interceptions: 0,
    rushingYards: 0,
    rushingTds: 0,
    receptions: 0,
    receivingYards: 0,
    receivingTds: 0,
    fumblesLost: 0,
    twoPointConversions: 0,
    fgMadeShort: 0,
    fgMadeMid: 0,
    fgMadeLong: 0,
    fgMissed: 0,
    xpMade: 0,
    sacks: r(g.Sacks),
    defInterceptions: r(g.Interceptions),
    fumbleRecoveries: r(g.FumblesRecovered),
    defTds: r(g.DefensiveTouchdowns) + r(g.SpecialTeamsTouchdowns),
    safeties: r(g.Safeties),
    blockedKicks: r(g.BlockedKicks),
    pointsAllowed: r(g.PointsAllowed),
  };
}

/**
 * Trial keys scramble every figure, which shows up as fractional counts — nobody throws
 * 2.7 touchdowns. Real data has whole-number counts everywhere, so a single fractional
 * count anywhere in the response means the whole response is scrambled.
 */
export function isScrambled(players: Pick<FeedPlayerGame, "PassingTouchdowns" | "Receptions" | "RushingTouchdowns" | "FieldGoalsMade">[], defenses: Pick<FeedDefenseGame, "Sacks" | "Interceptions" | "PointsAllowed">[]): boolean {
  const frac = (n: number | null | undefined) => n != null && Math.abs(n - Math.round(n)) > 1e-9;
  return players.some((p) => frac(p.PassingTouchdowns) || frac(p.Receptions) || frac(p.RushingTouchdowns) || frac(p.FieldGoalsMade)) || defenses.some((d) => frac(d.Interceptions) || frac(d.PointsAllowed));
}
