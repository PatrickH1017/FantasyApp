import { describe, expect, it } from "vitest";
import { hasRoom, joinRoute, openSpots, resolveInvitee, scoringLabel, visibilityLabel } from "./membership";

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
    expect(joinRoute({ isMember: true, openJoin: false, capacity: full, invited: false, codeMatches: false })).toBe("member");
  });
  it("a full league admits nobody new", () => {
    expect(joinRoute({ isMember: false, openJoin: true, capacity: full, invited: true, codeMatches: true })).toBeNull();
  });
  it("invite beats code beats open-join", () => {
    expect(joinRoute({ isMember: false, openJoin: true, capacity: room, invited: true, codeMatches: true })).toBe("invited");
    expect(joinRoute({ isMember: false, openJoin: true, capacity: room, invited: false, codeMatches: true })).toBe("code");
    expect(joinRoute({ isMember: false, openJoin: true, capacity: room, invited: false, codeMatches: false })).toBe("open");
    expect(joinRoute({ isMember: false, openJoin: false, capacity: room, invited: false, codeMatches: false })).toBeNull();
  });
});

describe("resolveInvitee", () => {
  it("emails by email, names by usernameKey", () => {
    expect(resolveInvitee(" Mike@Example.com ")).toEqual({ email: "mike@example.com" });
    expect(resolveInvitee("Fantasy Mike")).toEqual({ usernameKey: "fantasymike" });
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

describe("visibilityLabel", () => {
  it("reads both switches, in the viewing-then-joining order the forms use", () => {
    expect(visibilityLabel({ isPublic: false, openJoin: false })).toBe("Private to view · invite only to join");
    expect(visibilityLabel({ isPublic: true, openJoin: false })).toBe("Public to view · invite only to join");
    expect(visibilityLabel({ isPublic: false, openJoin: true })).toBe("Private to view · anyone can join");
  });
});
