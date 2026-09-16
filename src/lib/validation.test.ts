import { describe, expect, it } from "vitest";
import { accountSetupGap, usernameSchema, safeNextPath, threadSortSchema, topWindowSchema } from "./validation";

describe("usernameSchema", () => {
  it("accepts ordinary names and trims whitespace", () => {
    expect(usernameSchema.parse("  Mike_R  ")).toBe("Mike_R");
    expect(usernameSchema.parse("O'Brien")).toBe("O'Brien");
  });

  it("rejects too short, too long, and markup", () => {
    expect(usernameSchema.safeParse("a").success).toBe(false);
    expect(usernameSchema.safeParse("x".repeat(25)).success).toBe(false);
    expect(usernameSchema.safeParse("<script>").success).toBe(false);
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

describe("toUsernameKey", () => {
  it("collapses case, spacing and punctuation look-alikes to one key", async () => {
    const { toUsernameKey } = await import("./validation");
    expect(toUsernameKey("Mike")).toBe("mike");
    expect(toUsernameKey("  Fantasy   Mike ")).toBe("fantasymike");
    expect(toUsernameKey("FantasyMike")).toBe("fantasymike");
    expect(toUsernameKey("fantasy_mike")).toBe("fantasymike");
    expect(toUsernameKey("Fantasy.Mike")).toBe(toUsernameKey("fantasy-mike"));
  });
});

describe("accountSetupGap", () => {
  const done = { email: "a@b.com", hasPassword: true, emailVerifiedAt: new Date() };

  it("says nothing is missing for a finished account", () => {
    expect(accountSetupGap(done)).toBeNull();
  });

  it("asks for the email first — nothing else matters without one", () => {
    expect(accountSetupGap({ ...done, email: null, hasPassword: false, emailVerifiedAt: null })).toBe("email");
  });

  it("then the password", () => {
    expect(accountSetupGap({ ...done, hasPassword: false, emailVerifiedAt: null })).toBe("password");
  });

  it("then the confirmation", () => {
    expect(accountSetupGap({ ...done, emailVerifiedAt: null })).toBe("confirm");
  });
});

describe("momentTitle", () => {
  it("uses the first line, clipped, and never comes back empty", async () => {
    const { momentTitle, momentInputSchema, MOMENT_BODY_MAX } = await import("./validation");
    expect(momentTitle("TD!!! Kaelon Black just housed it\nunreal")).toBe("TD!!! Kaelon Black just housed it");
    expect(momentTitle("x".repeat(100))).toBe(`${"x".repeat(77)}…`);
    expect(momentTitle("   \n")).toBe("Moment");
    expect(momentInputSchema.safeParse({ body: "y".repeat(MOMENT_BODY_MAX + 1) }).success).toBe(false);
    expect(momentInputSchema.safeParse({ body: "fine", mediaUrl: "", isHighlight: true }).success).toBe(true);
  });
});
