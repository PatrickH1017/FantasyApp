import { describe, expect, it } from "vitest";
import { communityNameSchema, communitySlug, isReservedCommunityName } from "./communities";

describe("community names", () => {
  it("reserves every form of every NFL team's name, however it is cased or spaced", () => {
    for (const name of ["NYJ", "nyj", "Jets", "JETS ", "New York Jets", "new york  jets", "Kansas City Chiefs", "chiefs", "SF", "49ers"]) {
      expect(isReservedCommunityName(name), name).toBe(true);
    }
    for (const name of ["Home Run lovers", "Jets fans", "Dynasty Nerds", "Patrick Mahomes"]) {
      expect(isReservedCommunityName(name), name).toBe(false);
    }
  });

  it("validates the shape and refuses a team name", () => {
    expect(communityNameSchema.safeParse("Home Run lovers").success).toBe(true);
    expect(communityNameSchema.safeParse("Jets").success).toBe(false);
    expect(communityNameSchema.safeParse("ab").success).toBe(false);
    expect(communityNameSchema.safeParse("<script>").success).toBe(false);
    expect(communityNameSchema.safeParse("___").success).toBe(false);
  });

  it("turns a name into a slug", () => {
    expect(communitySlug("Home Run lovers")).toBe("home-run-lovers");
    expect(communitySlug("  Dynasty & Devy!  ")).toBe("dynasty-devy");
    expect(communitySlug("O'Brien's corner")).toBe("o-brien-s-corner");
  });
});
