import { describe, expect, it } from "vitest";
import { hasRoom, joinRoute, openSpots, resolveInvitee, scoringLabel } from "./membership";

describe("capacity", () => {
  it("counts unclaimed franchises plus room to create more", () => {
    expect(openSpots({ teamCount: 10, unclaimed: 3, maxTeams: 12 })).toBe(5);
    expect(openSpots({ teamCount: 12, unclaimed: 0, maxTeams: 12 })).toBe(0);
    expect(openSpots({ teamCount: 12, unclaimed: 2, maxTeams: 10 })).toBe(2); // over max, still claimable
    expect(hasRoom({ teamCount: 12, unclaimed: 0, maxTeams: 12 })).toBe(false);
  });
});

describe("joinRoute", () => {
  const room = { teamCount: 4, unclaimed: 2, maxTeams: 12 };
  const full = { teamCount: 12, unclaimed: 0, maxTeams: 12 };
  it("members are members regardless", () => {
    expect(joinRoute({ isMember: true, isPublic: false, capacity: full, invited: false, codeMatches: false })).toBe("member");
  });
  it("a full league admits nobody new", () => {
    expect(joinRoute({ isMember: false, isPublic: true, capacity: full, invited: true, codeMatches: true })).toBeNull();
  });
  it("invite beats code beats public", () => {
    expect(joinRoute({ isMember: false, isPublic: true, capacity: room, invited: true, codeMatches: true })).toBe("invited");
    expect(joinRoute({ isMember: false, isPublic: true, capacity: room, invited: false, codeMatches: true })).toBe("code");
    expect(joinRoute({ isMember: false, isPublic: true, capacity: room, invited: false, codeMatches: false })).toBe("public");
    expect(joinRoute({ isMember: false, isPublic: false, capacity: room, invited: false, codeMatches: false })).toBeNull();
  });
});

describe("resolveInvitee", () => {
  it("emails by email, names by nameKey", () => {
    expect(resolveInvitee(" Mike@Example.com ")).toEqual({ email: "mike@example.com" });
    expect(resolveInvitee("Fantasy Mike")).toEqual({ nameKey: "fantasymike" });
    expect(resolveInvitee("   ")).toBeNull();
  });
});

describe("scoringLabel", () => {
  it("names the common presets and describes anything else", () => {
    expect(scoringLabel({})).toBe("Standard");
    expect(scoringLabel({ reception: 0.5 })).toBe("Half PPR");
    expect(scoringLabel({ reception: 1 })).toBe("PPR");
    expect(scoringLabel({ reception: 0.75 })).toBe("0.75 per reception");
  });
});
