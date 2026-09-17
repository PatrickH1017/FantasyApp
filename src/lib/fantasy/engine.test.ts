import { describe, expect, it } from "vitest";
import { autoPick, positionCap, rosterSize, shuffle, snakeOrder } from "./draft";
import { roundRobin } from "./schedule";
import { SCORING_PRESETS, rulesFromRows, rulesToRows, scoreStatLine } from "./scoring";
import {
  computeStandings,
  effectivePlayoffTeams,
  gameLines,
  headToHead,
  nextPlayoffRound,
  notableMatchups,
  seedPlayoffs,
  streakOf,
  type ScoredMatchup,
} from "./standings";

describe("scoring", () => {
  it("scores a stat line under each preset", () => {
    // 300 pass yds, 2 pass TD, 1 INT, 40 rush yds, 5 rec, 60 rec yds, 1 rec TD
    const line = { passingYards: 300, passingTd: 2, interception: 1, rushingYards: 40, reception: 5, receivingYards: 60, receivingTd: 1 };
    expect(scoreStatLine({ fgMadeShort: 1, fgMadeMid: 1, fgMadeLong: 1, fgMissed: 1, xpMade: 3 }, SCORING_PRESETS.standard.rules)).toBe(3 + 4 + 5 - 1 + 3);
    // A defense: 3 sacks, a pick, a fumble, a TD, and 10 points allowed (7–13 tier).
    expect(scoreStatLine({ sack: 3, defInterception: 1, fumbleRecovery: 1, defTd: 1, pointsAllowed: 10 }, SCORING_PRESETS.standard.rules)).toBe(3 + 2 + 2 + 6 + 4);
    expect(scoreStatLine({ pointsAllowed: 0 }, SCORING_PRESETS.standard.rules)).toBe(10);
    expect(scoreStatLine({ pointsAllowed: 41 }, SCORING_PRESETS.standard.rules)).toBe(-4);
    // No pointsAllowed at all (a skill player) → no tier applies.
    expect(scoreStatLine({ rushingYards: 10 }, SCORING_PRESETS.standard.rules)).toBe(1);
    expect(scoreStatLine(line, SCORING_PRESETS.standard.rules)).toBe(12 + 8 - 2 + 4 + 0 + 6 + 6);
    expect(scoreStatLine(line, SCORING_PRESETS.halfPpr.rules)).toBe(34 + 2.5);
    expect(scoreStatLine(line, SCORING_PRESETS.ppr.rules)).toBe(34 + 5);
  });

  it("ignores stats the league doesn't score and rounds to cents", () => {
    expect(scoreStatLine({ passingYards: 333 }, { passingYards: 0.04 })).toBe(13.32);
    expect(scoreStatLine({ reception: 9 }, { passingTd: 4 })).toBe(0);
  });

  it("round-trips rules through database rows", () => {
    const rows = rulesToRows(SCORING_PRESETS.ppr.rules);
    expect(rows.find((r) => r.statKey === "reception")?.points).toBe(1);
    expect(rulesFromRows([...rows, { statKey: "notAStat", points: 99 }])).toEqual(SCORING_PRESETS.ppr.rules);
  });
});

describe("draft", () => {
  it("snakes the order", () => {
    const slots = snakeOrder(["a", "b", "c"], 3);
    expect(slots.map((s) => s.teamSeasonId).join("")).toBe("abccbaabc");
    expect(slots[3]).toEqual({ round: 2, pickNumber: 4, teamSeasonId: "c" });
    expect(slots).toHaveLength(9);
  });

  it("roster size is the number of rounds", () => {
    expect(rosterSize({ qbSlots: 1, rbSlots: 2, wrSlots: 2, teSlots: 1, flexSlots: 1, kSlots: 1, defSlots: 1, benchSlots: 6 })).toBe(15);
  });

  it("shuffle is a permutation and deterministic under a fixed rng", () => {
    const out = shuffle(["a", "b", "c", "d"], () => 0.5);
    expect([...out].sort()).toEqual(["a", "b", "c", "d"]);
    expect(shuffle(["a", "b", "c", "d"], () => 0.5)).toEqual(out);
  });

  it("auto-pick fills starters before taking a luxury pick", () => {
    const slots = { qbSlots: 1, rbSlots: 2, wrSlots: 2, teSlots: 1, flexSlots: 1, kSlots: 1, defSlots: 1, benchSlots: 6 };
    const board = [
      { id: "qb2", position: "QB" },
      { id: "rb1", position: "RB" },
      { id: "wr1", position: "WR" },
    ];
    // Already has a QB → skips the higher-ranked QB, takes the RB (an unfilled starter).
    expect(autoPick(board, { QB: 1 }, slots)?.id).toBe("rb1");
    // Starters full everywhere → best available under the cap; QB cap is 2 so qb2 is fine.
    expect(autoPick(board, { QB: 1, RB: 2, WR: 2, TE: 1 }, slots)?.id).toBe("qb2");
    // At the QB cap → skips to the RB.
    expect(autoPick(board, { QB: 2, RB: 2, WR: 2, TE: 1 }, slots)?.id).toBe("rb1");
    expect(positionCap("RB", slots)).toBe(2 + 1 + 1);
    expect(positionCap("K", slots)).toBe(1);
    expect(positionCap("DEF", slots)).toBe(1);
    expect(positionCap("LB", slots)).toBe(0);
    expect(autoPick([], {}, slots)).toBeNull();
  });

  it("auto-pick leaves the kicker and defense for the last picks", () => {
    const slots = { qbSlots: 1, rbSlots: 2, wrSlots: 2, teSlots: 1, flexSlots: 1, kSlots: 1, defSlots: 1, benchSlots: 6 };
    const board = [
      { id: "k1", position: "K" },
      { id: "def1", position: "DEF" },
      { id: "rb9", position: "RB" },
      { id: "wr9", position: "WR" },
    ];
    const full = { QB: 1, RB: 2, WR: 2, TE: 1 };
    // Plenty of picks left: a bench RB beats the top-ranked kicker even with K/DEF open.
    expect(autoPick(board, full, slots, 8)?.id).toBe("rb9");
    // Two picks left and two late slots open: it's time.
    expect(autoPick(board, full, slots, 2)?.id).toBe("k1");
    expect(autoPick(board, { ...full, K: 1 }, slots, 1)?.id).toBe("def1");
    // Both filled: back to skill players; a second kicker is never taken over one.
    expect(autoPick(board, { ...full, K: 1, DEF: 1 }, slots, 1)?.id).toBe("rb9");
    // Nothing but late positions left on the board: take them rather than nothing.
    expect(autoPick([{ id: "k2", position: "K" }], { ...full, K: 1, DEF: 1 }, slots, 3)?.id).toBe("k2");
  });
});

describe("schedule", () => {
  it("every team plays exactly once a week, and everyone once per cycle", () => {
    const teams = ["a", "b", "c", "d", "e", "f"];
    const games = roundRobin(teams, 5); // one full cycle for 6 teams
    for (let week = 1; week <= 5; week++) {
      const inWeek = games.filter((g) => g.week === week).flatMap((g) => [g.homeId, g.awayId]);
      expect([...inWeek].sort()).toEqual([...teams].sort());
    }
    const pairs = new Set(games.map((g) => [g.homeId, g.awayId].sort().join("-")));
    expect(pairs.size).toBe(15); // C(6,2)
  });

  it("gives an odd league one bye per week and cycles past one round-robin", () => {
    const games = roundRobin(["a", "b", "c"], 4);
    expect(games.filter((g) => g.week === 1)).toHaveLength(1);
    expect(games).toHaveLength(4);
    // week 4 repeats week 1's pairing with home/away flipped
    const w1 = games.find((g) => g.week === 1)!;
    const w4 = games.find((g) => g.week === 4)!;
    expect([w4.homeId, w4.awayId]).toEqual([w1.awayId, w1.homeId]);
  });

  it("needs two teams", () => {
    expect(roundRobin(["a"], 3)).toEqual([]);
  });
});

describe("standings", () => {
  const m = (week: number, homeId: string, awayId: string, homeScore: number | null, awayScore: number | null): ScoredMatchup => ({
    week,
    homeId,
    awayId,
    homeScore,
    awayScore,
  });
  const games = [
    m(1, "a", "b", 120, 100),
    m(1, "c", "d", 90, 95),
    m(2, "a", "c", 110, 130),
    m(2, "b", "d", 100, 100),
    m(3, "a", "d", null, null), // not played yet
  ];

  it("computes records, points and streaks; unplayed games don't count", () => {
    const table = computeStandings(["a", "b", "c", "d"], games);
    const byId = Object.fromEntries(table.map((s) => [s.teamId, s]));
    expect(byId.a).toMatchObject({ wins: 1, losses: 1, ties: 0, pointsFor: 230, pointsAgainst: 230, streak: "L1" });
    expect(byId.d).toMatchObject({ wins: 1, losses: 0, ties: 1, pointsFor: 195, streak: "T1" });
    expect(byId.c).toMatchObject({ wins: 1, losses: 1, streak: "W1" });
  });

  it("orders by win percentage, then head-to-head, then points for", () => {
    const table = computeStandings(["a", "b", "c", "d"], games);
    expect(table.map((s) => s.teamId)).toEqual(["d", "c", "a", "b"]);
    // c and a are both 1-1: c beat a head-to-head, so c ranks above a despite fewer points.
    expect(headToHead(games, "c", "a")).toMatchObject({ wins: 1, losses: 0 });
  });

  it("streaks", () => {
    expect(streakOf([])).toBe("—");
    expect(streakOf(["W", "W", "L", "W", "W", "W"])).toBe("W3");
    expect(streakOf(["W", "L"])).toBe("L1");
  });

  it("playoff seeding with byes", () => {
    expect(seedPlayoffs(6)).toEqual([
      { round: 1, homeSeed: 1, awaySeed: null },
      { round: 1, homeSeed: 2, awaySeed: null },
      { round: 1, homeSeed: 3, awaySeed: 6 },
      { round: 1, homeSeed: 4, awaySeed: 5 },
    ]);
    expect(seedPlayoffs(4)).toHaveLength(2);
    expect(() => seedPlayoffs(5)).toThrow();
    // After round 1 of a 6-team bracket: 1, 2 (byes) + winners 3 and 5 → 1v5, 2v3.
    expect(nextPlayoffRound(1, [5, 1, 3, 2])).toEqual([
      { round: 2, homeSeed: 1, awaySeed: 5 },
      { round: 2, homeSeed: 2, awaySeed: 3 },
    ]);
  });

  it("finds the notable games", () => {
    const { highestScoring, closest, biggestBlowouts } = notableMatchups(games, 1);
    expect(highestScoring[0]).toMatchObject({ week: 2, homeId: "a", awayId: "c" });
    expect(closest[0]).toMatchObject({ week: 2, homeId: "b", awayId: "d" });
    expect(biggestBlowouts[0]).toMatchObject({ week: 1, homeId: "a", awayId: "b" });
  });
});

describe("standings tiebreak is deterministic under circular head-to-head", () => {
  const m = (week: number, homeId: string, awayId: string, homeScore: number, awayScore: number): ScoredMatchup => ({ week, homeId, awayId, homeScore, awayScore });
  // a beat b, b beat c, c beat a — all 1-1 among themselves. d is 0-3, e is 3-0.
  const games = [
    m(1, "a", "b", 100, 90),
    m(2, "b", "c", 100, 90),
    m(3, "c", "a", 100, 90),
    m(4, "e", "d", 100, 90),
    m(5, "e", "d", 100, 90),
    m(6, "e", "d", 100, 90),
  ];
  // Points for: a 190, b 190, c 190 → all equal too; fall through to id.
  it("gives the same order for any input order", () => {
    const orders = [
      ["a", "b", "c", "d", "e"],
      ["c", "b", "a", "e", "d"],
      ["e", "d", "c", "a", "b"],
    ].map((ids) => computeStandings(ids, games).map((s) => s.teamId));
    expect(orders[1]).toEqual(orders[0]);
    expect(orders[2]).toEqual(orders[0]);
    expect(orders[0]).toEqual(["e", "a", "b", "c", "d"]);
  });

  it("uses record against the tied group, then points for", () => {
    // x, y, z all 2-1 overall; x beat both y and z (2-0 vs group) → x first; y beat z → y second.
    const g2 = [
      m(1, "x", "y", 100, 90),
      m(2, "x", "z", 100, 90),
      m(3, "y", "z", 120, 90),
      m(4, "w", "x", 100, 90), // x loses to w
      m(5, "w", "y", 100, 90),
      m(6, "w", "z", 90, 100), // z beats w
    ];
    const table = computeStandings(["w", "x", "y", "z"], g2).map((s) => s.teamId);
    // w: 2-1, x: 2-1, y: 1-2, z: 1-2.  w vs x: x lost to w → w ahead of x. y vs z: y beat z → y ahead.
    expect(table).toEqual(["w", "x", "y", "z"]);
  });
});

describe("effectivePlayoffTeams", () => {
  it("uses the league's setting when enough teams exist, else the biggest bracket that fits", () => {
    expect(effectivePlayoffTeams(6, 10)).toBe(6);
    expect(effectivePlayoffTeams(8, 8)).toBe(8);
    expect(effectivePlayoffTeams(6, 4)).toBe(4);
    expect(effectivePlayoffTeams(8, 7)).toBe(6);
    expect(effectivePlayoffTeams(6, 3)).toBeNull();
  });
});

describe("gameLines", () => {
  const names: Record<string, string> = { a: "Alpha", b: "Bravo", c: "Charlie" };
  const nameOf = (id: string) => names[id];
  const games = [
    { week: 1, homeId: "a", awayId: "b", homeScore: 100, awayScore: 90 },
    { week: 2, homeId: "c", awayId: "a", homeScore: 80, awayScore: 85.5 },
    { week: 3, homeId: "b", awayId: "a", homeScore: null, awayScore: null },
  ];
  it("names this week's opponent with vs/@ and the last result", () => {
    expect(gameLines("a", games, nameOf, 3)).toEqual({ next: "@ Bravo", last: "W 85.5–80.0 @ Charlie" });
    expect(gameLines("b", games, nameOf, 3)).toEqual({ next: "vs Alpha", last: "L 90.0–100.0 @ Alpha" });
  });
  it("handles byes, no current week, and no games yet", () => {
    expect(gameLines("a", [{ week: 4, homeId: "a", awayId: "a", homeScore: 0, awayScore: 0 }], nameOf, 4)).toEqual({ next: "bye", last: null });
    expect(gameLines("c", games, nameOf, null)).toEqual({ next: null, last: "L 80.0–85.5 vs Alpha" });
    expect(gameLines("c", [], nameOf, 1)).toEqual({ next: null, last: null });
  });
});

describe("gamesBehind", () => {
  it("is half the gap in wins plus losses, ties counting half each way", async () => {
    const { gamesBehind, formatGamesBehind } = await import("./standings");
    const leader = { wins: 5, losses: 1, ties: 0 };
    expect(gamesBehind(leader, leader)).toBe(0);
    expect(gamesBehind(leader, { wins: 4, losses: 2, ties: 0 })).toBe(1);
    expect(gamesBehind(leader, { wins: 3, losses: 2, ties: 1 })).toBe(1.5);
    expect(gamesBehind(leader, { wins: 2, losses: 4, ties: 0 })).toBe(3);
    // A team with a game in hand can be half a game back without another loss.
    expect(gamesBehind(leader, { wins: 4, losses: 1, ties: 0 })).toBe(0.5);
    expect([0, 1, 1.5, 3].map(formatGamesBehind)).toEqual(["—", "1", "1.5", "3"]);
  });
});
