import { describe, expect, it } from "vitest";
import { parsePinKey, pinKey, pinScopePath } from "./pins";

describe("pin keys", () => {
  it("round-trip through the key string", () => {
    const scopes = [{ kind: "home" as const }, { kind: "player" as const, playerId: "4046" }, { kind: "team" as const, teamId: "KC" }];
    for (const s of scopes) expect(parsePinKey(pinKey(s))).toEqual(s);
    expect(pinKey({ kind: "team", teamId: "KC" })).toBe("team:KC");
    expect(pinScopePath({ kind: "player", playerId: "4046" })).toBe("/players/4046");
  });

  it("rejects anything that isn't a surface", () => {
    expect(parsePinKey("")).toBeNull();
    expect(parsePinKey("player:")).toBeNull();
    expect(parsePinKey("community:x")).toBeNull();
    expect(parsePinKey("team:KC;drop")).toBeNull();
  });
});
