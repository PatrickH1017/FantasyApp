import { describe, expect, it } from "vitest";
import { ROSTER_MAX, sortRoster } from "./roster";

describe("sortRoster", () => {
  it("orders by position, then Sleeper rank, then name", () => {
    const sorted = sortRoster([
      { name: "Zed TE", position: "TE", searchRank: 1 },
      { name: "Bob WR", position: "WR", searchRank: 5 },
      { name: "Al WR", position: "WR", searchRank: 5 },
      { name: "Unranked RB", position: "RB", searchRank: null },
      { name: "Star RB", position: "RB", searchRank: 2 },
      { name: "QB1", position: "QB", searchRank: 40 },
    ]);
    expect(sorted.map((p) => p.name)).toEqual([
      "QB1",
      "Star RB",
      "Unranked RB",
      "Al WR",
      "Bob WR",
      "Zed TE",
    ]);
  });

  it("does not mutate its input and has a sane cap", () => {
    const input = [{ name: "b", position: "WR", searchRank: 2 }, { name: "a", position: "QB", searchRank: 1 }];
    sortRoster(input);
    expect(input[0].name).toBe("b");
    expect(ROSTER_MAX).toBeGreaterThanOrEqual(17);
  });
});
