import { describe, expect, it } from "vitest";
import { afterClaim, initialWaiverOrder, ordinal, waiverLabel } from "./waivers";

describe("waiver order", () => {
  it("opens as the reverse of the draft", () => {
    expect(initialWaiverOrder(["a", "b", "c", "d"])).toEqual(["d", "c", "b", "a"]);
  });
  it("sends a claiming team to the back", () => {
    expect(afterClaim(["d", "c", "b", "a"], "d")).toEqual(["c", "b", "a", "d"]);
    expect(afterClaim(["c", "b", "a", "d"], "a")).toEqual(["c", "b", "d", "a"]);
  });
  it("a team that somehow isn't in the list joins at the back", () => {
    expect(afterClaim(["a", "b"], "c")).toEqual(["a", "b", "c"]);
  });
  it("labels the position", () => {
    expect(waiverLabel(1, 10)).toBe("1st of 10");
    expect(waiverLabel(3, 10)).toBe("3rd of 10");
    expect(waiverLabel(11, 12)).toBe("11th of 12");
    expect(waiverLabel(null, 10)).toBe("—");
    expect(ordinal(22)).toBe("22nd");
  });
});
