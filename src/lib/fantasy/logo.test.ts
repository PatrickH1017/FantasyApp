import { describe, expect, it } from "vitest";
import { COLOR_CLASS, isTeamColor, isTeamLogo, TEAM_COLORS, TEAM_LOGOS, teamBadge } from "./logo";

describe("teamBadge", () => {
  it("uses what the team picked", () => {
    expect(teamBadge({ name: "Anything", logo: "🔥", logoColor: "up" })).toEqual({ logo: "🔥", color: "up" });
  });
  it("derives a stable badge from the name when unset", () => {
    const a = teamBadge({ name: "Pat's Pirates" });
    expect(teamBadge({ name: "Pat's Pirates" })).toEqual(a);
    expect(TEAM_LOGOS).toContain(a.logo);
    expect(TEAM_COLORS).toContain(a.color);
  });
  it("different names usually get different badges", () => {
    const names = ["Alpha Dogs", "Bravo Bunch", "Charlie Crew", "Delta Force", "End Zone Elite", "The Blitz"];
    const badges = new Set(names.map((name) => JSON.stringify(teamBadge({ name }))));
    expect(badges.size).toBeGreaterThan(3);
  });
  it("ignores junk stored in the columns", () => {
    const b = teamBadge({ name: "Team", logo: "not-an-emoji", logoColor: "chartreuse" });
    expect(TEAM_LOGOS).toContain(b.logo);
    expect(TEAM_COLORS).toContain(b.color);
    expect(isTeamLogo("🏈")).toBe(true);
    expect(isTeamLogo("x")).toBe(false);
    expect(isTeamColor("accent")).toBe(true);
    expect(isTeamColor("blue")).toBe(false);
  });
  it("every colour has classes", () => {
    for (const c of TEAM_COLORS) expect(COLOR_CLASS[c]).toBeTruthy();
  });
});
