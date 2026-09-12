import { describe, expect, it } from "vitest";
import {
  bracketDue,
  bracketRoundCloseAt,
  bracketRoundOpen,
  bracketSeedOrder,
  bracketSizeFor,
  buildFirstRound,
  canStartBracket,
  decideMatch,
  isLeagueWinnerEligible,
  leagueWinnerBadge,
  predictionsOpen,
  rankForSeeding,
  roundCount,
  roundName,
  seasonYearFor,
  suggestedBracketStart,
  suggestedCloseDate,
  titleLabel,
} from "./league-winner";
describe("League Winner eligibility", () => {
  it("late or unranked players are eligible; early picks are not", () => {
    expect(isLeagueWinnerEligible({ preseasonRank: 61, leagueWinnerEligible: null }, 60)).toBe(true);
    expect(isLeagueWinnerEligible({ preseasonRank: null, leagueWinnerEligible: null }, 60)).toBe(true);
    expect(isLeagueWinnerEligible({ preseasonRank: 60, leagueWinnerEligible: null }, 60)).toBe(false);
    expect(isLeagueWinnerEligible({ preseasonRank: 1, leagueWinnerEligible: null }, 60)).toBe(false);
  });

  it("an admin override beats the rule in both directions", () => {
    expect(isLeagueWinnerEligible({ preseasonRank: 1, leagueWinnerEligible: true }, 60)).toBe(true);
    expect(isLeagueWinnerEligible({ preseasonRank: 200, leagueWinnerEligible: false }, 60)).toBe(false);
  });
});

describe("season timing", () => {
  it("names the season for the year it kicks off", () => {
    expect(seasonYearFor(new Date("2026-09-11T00:00:00Z"))).toBe(2026);
    expect(seasonYearFor(new Date("2027-01-15T00:00:00Z"))).toBe(2026);
    expect(seasonYearFor(new Date("2027-03-01T00:00:00Z"))).toBe(2027);
  });

  it("predictions need both the status and the deadline", () => {
    const now = new Date("2026-09-11T12:00:00Z");
    const future = new Date("2026-09-30T06:00:00Z");
    const past = new Date("2026-09-01T06:00:00Z");
    expect(predictionsOpen({ status: "PREDICTIONS", predictionsCloseAt: future }, now)).toBe(true);
    expect(predictionsOpen({ status: "PREDICTIONS", predictionsCloseAt: past }, now)).toBe(false);
    expect(predictionsOpen({ status: "LOCKED", predictionsCloseAt: future }, now)).toBe(false);
  });

  it("suggests a Tuesday-morning close around the end of Week 4", () => {
    const d = suggestedCloseDate(2026);
    expect(d.getUTCDay()).toBe(2);
    expect(d.getUTCMonth() === 8 || d.getUTCMonth() === 9).toBe(true);
    expect(d.getUTCHours()).toBe(6);
  });

  it("badge ids are stable per year", () => {
    expect(leagueWinnerBadge(2026)).toEqual({ badge: "league-winner-2026", label: "🏆 Called it 2026" });
  });
});

describe("bracket seeding", () => {
  it("sizes the bracket to what the picks can fill", () => {
    expect(bracketSizeFor(1, 8)).toBe(0);
    expect(bracketSizeFor(2, 8)).toBe(2);
    expect(bracketSizeFor(5, 8)).toBe(4);
    expect(bracketSizeFor(9, 8)).toBe(8);
    expect(bracketSizeFor(40, 16)).toBe(16);
    expect(roundCount(8)).toBe(3);
  });

  it("lays seeds out so the top two can only meet in the final", () => {
    expect(bracketSeedOrder(2)).toEqual([1, 2]);
    expect(bracketSeedOrder(4)).toEqual([1, 4, 2, 3]);
    expect(bracketSeedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(bracketSeedOrder(16)).toEqual([1, 16, 8, 9, 4, 13, 5, 12, 2, 15, 7, 10, 3, 14, 6, 11]);
  });

  it("ranks by picks, then the bigger underdog, then name", () => {
    const ranked = rankForSeeding([
      { playerId: "a", count: 3, preseasonRank: 80, name: "Aaron" },
      { playerId: "b", count: 5, preseasonRank: 120, name: "Bob" },
      { playerId: "c", count: 3, preseasonRank: null, name: "Carl" },
      { playerId: "d", count: 3, preseasonRank: 80, name: "Aardvark" },
    ]);
    expect(ranked.map((p) => p.playerId)).toEqual(["b", "c", "d", "a"]);
  });

  it("builds the first round from the seeding order", () => {
    const seeded = ["s1", "s2", "s3", "s4"].map((playerId) => ({ playerId }));
    expect(buildFirstRound(seeded, 4)).toEqual([
      { slot: 0, home: { playerId: "s1", seed: 1 }, away: { playerId: "s4", seed: 4 } },
      { slot: 1, home: { playerId: "s2", seed: 2 }, away: { playerId: "s3", seed: 3 } },
    ]);
  });

  it("more votes wins; a tie goes to the better seed", () => {
    expect(decideMatch({ homeSeed: 1, awaySeed: 8, homeVotes: 2, awayVotes: 5 })).toBe("away");
    expect(decideMatch({ homeSeed: 1, awaySeed: 8, homeVotes: 0, awayVotes: 0 })).toBe("home");
    expect(decideMatch({ homeSeed: 5, awaySeed: 4, homeVotes: 3, awayVotes: 3 })).toBe("away");
  });

  it("names rounds from the final backwards", () => {
    expect(roundName(3, 3)).toBe("Final");
    expect(roundName(2, 3)).toBe("Semifinals");
    expect(roundName(1, 3)).toBe("Quarterfinals");
    expect(roundName(1, 4)).toBe("Round of 16");
    expect(roundName(1, 1)).toBe("Final");
  });

  it("the bracket can start once picks are no longer accepted", () => {
    const now = new Date("2026-10-15T12:00:00Z");
    const past = new Date("2026-10-01T06:00:00Z");
    const future = new Date("2026-11-01T06:00:00Z");
    expect(canStartBracket({ status: "PREDICTIONS", predictionsCloseAt: future }, now)).toBe(false);
    expect(canStartBracket({ status: "PREDICTIONS", predictionsCloseAt: past }, now)).toBe(true);
    expect(canStartBracket({ status: "LOCKED", predictionsCloseAt: future }, now)).toBe(true);
    expect(canStartBracket({ status: "BRACKET", predictionsCloseAt: past }, now)).toBe(false);
  });

  it("a round takes votes only while the bracket is live and the clock hasn't run out", () => {
    const now = new Date("2026-12-10T12:00:00Z");
    expect(bracketRoundOpen({ status: "BRACKET", bracketRoundClosesAt: new Date("2026-12-12T06:00:00Z") }, now)).toBe(true);
    expect(bracketRoundOpen({ status: "BRACKET", bracketRoundClosesAt: new Date("2026-12-09T06:00:00Z") }, now)).toBe(false);
    expect(bracketRoundOpen({ status: "COMPLETE", bracketRoundClosesAt: new Date("2026-12-12T06:00:00Z") }, now)).toBe(false);
  });

  it("suggests a Tuesday in the second week of December", () => {
    const d = suggestedBracketStart(2026);
    expect(d.getUTCDay()).toBe(2);
    expect(d.getUTCMonth()).toBe(11);
    expect(d.getUTCDate()).toBeGreaterThanOrEqual(8);
    expect(d.getUTCDate()).toBeLessThanOrEqual(14);
  });
});

describe("title labels", () => {
  it("calls the reigning champ last year's winner, older titles by year", () => {
    expect(titleLabel(2026, 2026)).toBe("2026 League Winner");
    expect(titleLabel(2026, 2027)).toBe("Last year's League Winner (2026)");
    expect(titleLabel(2026, 2028)).toBe("2026 League Winner");
  });
});

describe("bracket schedule", () => {
  const base = { status: "LOCKED" as const, predictionsCloseAt: new Date("2026-10-06T06:00:00Z"), bracketRound: 0 };
  const start = new Date("2026-12-08T06:00:00Z");

  it("starts by itself once the date arrives and picks are locked", () => {
    expect(bracketDue({ ...base, bracketStartsAt: start }, new Date("2026-12-08T07:00:00Z"))).toBe(true);
    expect(bracketDue({ ...base, bracketStartsAt: start }, new Date("2026-12-07T07:00:00Z"))).toBe(false);
    expect(bracketDue({ ...base, bracketStartsAt: null }, new Date("2026-12-08T07:00:00Z"))).toBe(false);
    expect(bracketDue({ ...base, bracketStartsAt: start, bracketRound: 1 }, new Date("2026-12-08T07:00:00Z"))).toBe(false);
    // Picks still open (deadline in the future) → wait.
    expect(
      bracketDue(
        { ...base, status: "PREDICTIONS", predictionsCloseAt: new Date("2026-12-20T00:00:00Z"), bracketStartsAt: start },
        new Date("2026-12-08T07:00:00Z"),
      ),
    ).toBe(false);
  });

  it("closes each round one week after the last, anchored to the start date", () => {
    expect(bracketRoundCloseAt(start, 1, 7, new Date("2026-12-08T06:30:00Z"))).toEqual(new Date("2026-12-15T06:00:00Z"));
    expect(bracketRoundCloseAt(start, 3, 7, new Date("2026-12-22T09:00:00Z"))).toEqual(new Date("2026-12-29T06:00:00Z"));
  });

  it("never gives a round less than two days when catching up", () => {
    const late = new Date("2026-12-20T00:00:00Z"); // round 1 should have closed Dec 15
    expect(bracketRoundCloseAt(start, 1, 7, late)).toEqual(new Date("2026-12-22T00:00:00Z"));
  });
});
