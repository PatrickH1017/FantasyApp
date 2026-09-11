import { describe, expect, it } from "vitest";
import { displayNameSchema, safeNextPath, threadSortSchema, topWindowSchema } from "./validation";

describe("displayNameSchema", () => {
  it("accepts ordinary names and trims whitespace", () => {
    expect(displayNameSchema.parse("  Mike_R  ")).toBe("Mike_R");
    expect(displayNameSchema.parse("O'Brien")).toBe("O'Brien");
  });

  it("rejects too short, too long, and markup", () => {
    expect(displayNameSchema.safeParse("a").success).toBe(false);
    expect(displayNameSchema.safeParse("x".repeat(25)).success).toBe(false);
    expect(displayNameSchema.safeParse("<script>").success).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("only allows same-site relative paths", () => {
    expect(safeNextPath("/players/1")).toBe("/players/1");
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath(undefined, "/x")).toBe("/x");
  });
});

describe("sort params", () => {
  it("fall back to defaults on garbage", () => {
    expect(threadSortSchema.parse("nonsense")).toBe("top");
    expect(threadSortSchema.parse("recent")).toBe("recent");
    expect(topWindowSchema.parse(undefined)).toBe("week");
    expect(topWindowSchema.parse("day")).toBe("day");
  });
});

describe("toNameKey", () => {
  it("collapses case, spacing and punctuation look-alikes to one key", async () => {
    const { toNameKey } = await import("./validation");
    expect(toNameKey("Mike")).toBe("mike");
    expect(toNameKey("  Fantasy   Mike ")).toBe("fantasymike");
    expect(toNameKey("FantasyMike")).toBe("fantasymike");
    expect(toNameKey("fantasy_mike")).toBe("fantasymike");
    expect(toNameKey("Fantasy.Mike")).toBe(toNameKey("fantasy-mike"));
  });
});
