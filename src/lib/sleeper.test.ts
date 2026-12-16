import { describe, expect, it } from "vitest";
import { parsePositionRanks } from "./sleeper";

describe("parsePositionRanks", () => {
  it("reads the PPR position rank for players who have played", () => {
    expect(
      parsePositionRanks({
        "9221": { gp: 12, pos_rank_ppr: 1, pos_rank_std: 2 },
        "9493": { gp: 7, pos_rank_ppr: 16 },
      }),
    ).toEqual({ "9221": 1, "9493": 16 });
  });

  it("leaves out players with no games, no rank or a placeholder rank", () => {
    expect(
      parsePositionRanks({
        a: { pos_rank_ppr: 3 },
        b: { gp: 0, pos_rank_ppr: 3 },
        c: { gp: 5 },
        d: { gp: 5, pos_rank_ppr: 999 },
        e: null,
      }),
    ).toEqual({});
  });

  it("is empty when the response isn't stats at all", () => {
    expect(parsePositionRanks(null)).toEqual({});
    expect(parsePositionRanks("Not Found")).toEqual({});
  });
});
