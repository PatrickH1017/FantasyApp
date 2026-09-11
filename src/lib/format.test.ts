import { describe, expect, it } from "vitest";
import { initials, normalizePersonName, timeAgo, utcDateKey } from "./format";

describe("format helpers", () => {
  it("normalizePersonName matches Sleeper's search_full_name shape", () => {
    expect(normalizePersonName("Kyle Pitts Sr.")).toBe("kylepitts");
    expect(normalizePersonName("A.J. Brown")).toBe("ajbrown");
    expect(normalizePersonName("Marvin Harrison Jr.")).toBe("marvinharrison");
    expect(normalizePersonName("Ja'Marr Chase")).toBe("jamarrchase");
  });

  it("initials", () => {
    expect(initials("Josh Allen")).toBe("JA");
    expect(initials("Cher")).toBe("CH");
    expect(initials("")).toBe("?");
  });

  it("timeAgo", () => {
    const now = new Date("2026-09-11T12:00:00Z");
    expect(timeAgo(new Date("2026-09-11T11:59:50Z"), now)).toBe("just now");
    expect(timeAgo(new Date("2026-09-11T11:30:00Z"), now)).toBe("30 minutes ago");
    expect(timeAgo(new Date("2026-09-09T12:00:00Z"), now)).toBe("2 days ago");
  });

  it("utcDateKey", () => {
    expect(utcDateKey(new Date("2026-09-11T23:59:59Z"))).toBe("2026-09-11");
  });
});
