import { describe, expect, it } from "vitest";
import { scoreStatLine, SCORING_PRESETS, statLineFromRow } from "@/lib/fantasy/scoring";
import { apiSeason, isScrambled, mapDefenseGame, mapPlayerGame, type FeedDefenseGame, type FeedPlayerGame } from "./sportsdataio";

const player = (over: Partial<FeedPlayerGame> = {}): FeedPlayerGame => ({
  PlayerID: 19801,
  Name: "Josh Allen",
  Team: "BUF",
  Position: "QB",
  Played: 1,
  PassingYards: 0,
  PassingTouchdowns: 0,
  PassingInterceptions: 0,
  RushingYards: 0,
  RushingTouchdowns: 0,
  Receptions: 0,
  ReceivingYards: 0,
  ReceivingTouchdowns: 0,
  FumblesLost: 0,
  TwoPointConversionPasses: 0,
  TwoPointConversionRuns: 0,
  TwoPointConversionReceptions: 0,
  FieldGoalsMade0to19: 0,
  FieldGoalsMade20to29: 0,
  FieldGoalsMade30to39: 0,
  FieldGoalsMade40to49: 0,
  FieldGoalsMade50Plus: 0,
  FieldGoalsAttempted: 0,
  FieldGoalsMade: 0,
  ExtraPointsMade: 0,
  IsGameOver: true,
  ...over,
});
const defense = (over: Partial<FeedDefenseGame> = {}): FeedDefenseGame => ({
  Team: "ARI",
  PointsAllowed: 17,
  Sacks: 3,
  Interceptions: 1,
  FumblesRecovered: 0,
  DefensiveTouchdowns: 1,
  SpecialTeamsTouchdowns: 0,
  Safeties: 0,
  BlockedKicks: 0,
  IsGameOver: true,
  ...over,
});

describe("SportsDataIO mapping", () => {
  it("maps a quarterback's line onto the stat columns and scores it", () => {
    const row = mapPlayerGame(player({ PassingYards: 300, PassingTouchdowns: 3, PassingInterceptions: 1, RushingYards: 20, TwoPointConversionPasses: 1 }));
    expect(row).toMatchObject({ passingYards: 300, passingTds: 3, interceptions: 1, rushingYards: 20, twoPointConversions: 1, pointsAllowed: null });
    expect(scoreStatLine(statLineFromRow(row), SCORING_PRESETS.standard.rules)).toBe(12 + 12 - 2 + 2 + 2);
  });
  it("buckets field goals by distance and derives misses", () => {
    const row = mapPlayerGame(player({ Position: "K", FieldGoalsMade20to29: 1, FieldGoalsMade30to39: 1, FieldGoalsMade40to49: 1, FieldGoalsMade50Plus: 1, FieldGoalsAttempted: 5, ExtraPointsMade: 2 }));
    expect(row).toMatchObject({ fgMadeShort: 2, fgMadeMid: 1, fgMadeLong: 1, fgMissed: 1, xpMade: 2 });
    expect(scoreStatLine(statLineFromRow(row), SCORING_PRESETS.standard.rules)).toBe(6 + 4 + 5 - 1 + 2);
  });
  it("maps a defense with raw points allowed and combined TDs", () => {
    const row = mapDefenseGame(defense({ SpecialTeamsTouchdowns: 1 }));
    expect(row).toMatchObject({ sacks: 3, defInterceptions: 1, defTds: 2, pointsAllowed: 17, passingYards: 0 });
    // 3 sacks + 1 INT + 2 TDs + 14–20 tier
    expect(scoreStatLine(statLineFromRow(row), SCORING_PRESETS.standard.rules)).toBe(3 + 2 + 12 + 1);
  });
  it("rounds and floors the scrambled fractions a trial key sends", () => {
    const row = mapPlayerGame(player({ PassingTouchdowns: 2.7, Receptions: -0.2 }));
    expect(row.passingTds).toBe(3);
    expect(row.receptions).toBe(0);
  });
  it("spots scrambled responses by fractional counts", () => {
    expect(isScrambled([player({ PassingTouchdowns: 2 })], [defense()])).toBe(false);
    expect(isScrambled([player({ PassingTouchdowns: 2.7 })], [defense()])).toBe(true);
    expect(isScrambled([player()], [defense({ PointsAllowed: 4.7 })])).toBe(true);
    expect(isScrambled([], [])).toBe(false);
  });
  it("names the season the way the API wants", () => {
    expect(apiSeason(2026)).toBe("2026REG");
  });
});
