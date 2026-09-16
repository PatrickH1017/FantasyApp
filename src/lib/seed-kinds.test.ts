import { describe, expect, it } from "vitest";
import { OFFICIAL_KINDS, OFFICIAL_SEED_PREFIXES, SEED_FLAIR, seedKind } from "./seed-kinds";

describe("seedKind", () => {
  it("reads the kind off the seedKey prefix", () => {
    expect(seedKind("injury:123:Questionable:1700000000")).toBe("injury");
    expect(seedKind("injury-cleared:123:2026-09-11")).toBe("injury-cleared");
    expect(seedKind("team:123:KC:2026-09-11")).toBe("team");
    expect(seedKind("team-season:KC:2026")).toBe("team-season");
    expect(seedKind("espn:987:123")).toBe("news");
    expect(seedKind("trending-add:123:2026-09-11")).toBe("trending");
    expect(seedKind("intro:123")).toBe("intro");
  });

  it("is null for user threads and unknown keys", () => {
    expect(seedKind(null)).toBeNull();
    expect(seedKind(undefined)).toBeNull();
    expect(seedKind("")).toBeNull();
    expect(seedKind("something-else:1")).toBeNull();
  });

  it("only the event-like kinds count as official", () => {
    expect(OFFICIAL_KINDS).toEqual(["injury", "injury-cleared", "team", "news"]);
    expect(OFFICIAL_SEED_PREFIXES).toEqual(["injury-cleared:", "injury:", "team:", "espn:"]);
    for (const kind of OFFICIAL_KINDS) expect(SEED_FLAIR[kind].official).toBe(true);
    expect(SEED_FLAIR.trending.official).toBe(false);
    expect(SEED_FLAIR.intro.official).toBe(false);
    expect(SEED_FLAIR["team-season"].official).toBe(false);
  });
});
