import { describe, expect, it } from "vitest";
import { parseBearer } from "./bearer";

describe("parseBearer", () => {
  it("extracts the token", () => {
    expect(parseBearer("Bearer abc.DEF-123_xyz")).toBe("abc.DEF-123_xyz");
    expect(parseBearer("bearer   tok ")).toBe("tok");
  });

  it("rejects anything else", () => {
    expect(parseBearer(null)).toBeNull();
    expect(parseBearer(undefined)).toBeNull();
    expect(parseBearer("")).toBeNull();
    expect(parseBearer("Basic abc")).toBeNull();
    expect(parseBearer("Bearer")).toBeNull();
    expect(parseBearer("Bearer two tokens")).toBeNull();
  });
});
