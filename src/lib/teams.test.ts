import { describe, expect, it } from "vitest";
import {
  buildTeamSchedule,
  computeRecord,
  CONFERENCES,
  DIVISIONS,
  formatRecord,
  nextGame,
  readableTextOn,
  TEAM_INFO,
  TEAM_NAMES,
  TEAMS,
  teamLogoUrl,
  teamName,
  type ScheduleGame,
} from "./teams";

describe("TEAMS", () => {
  it("has the 32 clubs, four to a division, with unique codes and hex colours", () => {
    expect(TEAMS).toHaveLength(32);
    expect(new Set(TEAMS.map((t) => t.id)).size).toBe(32);
    for (const conference of CONFERENCES) {
      for (const division of DIVISIONS) {
        expect(TEAMS.filter((t) => t.conference === conference && t.division === division)).toHaveLength(4);
      }
    }
    for (const t of TEAMS) {
      expect(t.color).toMatch(/^#[0-9A-F]{6}$/i);
      expect(t.altColor).toMatch(/^#[0-9A-F]{6}$/i);
    }
  });

  it("still answers the old name lookups", () => {
    expect(TEAM_NAMES.KC).toBe("Kansas City Chiefs");
    expect(teamName("SF")).toBe("San Francisco 49ers");
    expect(teamName(null)).toBe("Free agent");
    expect(teamName("XYZ")).toBe("XYZ");
    expect(TEAM_INFO.WAS.nickname).toBe("Commanders");
    expect(teamLogoUrl("KC")).toBe("https://sleepercdn.com/images/team_logos/nfl/kc.png");
  });
});

describe("readableTextOn", () => {
  it("puts dark text on the golds and white on the navies", () => {
    expect(readableTextOn(TEAM_INFO.PIT.color)).toBe("#111111");
    expect(readableTextOn(TEAM_INFO.NO.color)).toBe("#111111");
    expect(readableTextOn(TEAM_INFO.NE.color)).toBe("#ffffff");
    expect(readableTextOn(TEAM_INFO.KC.color)).toBe("#ffffff");
    expect(readableTextOn("nonsense")).toBe("#ffffff");
  });
});

const g = (week: number, home: string, away: string, hs: number | null, as: number | null, isOver = hs != null): ScheduleGame => ({
  week,
  homeTeam: home,
  awayTeam: away,
  kickoff: new Date(Date.UTC(2026, 8, 10 + week * 7)),
  isOver,
  homeScore: hs,
  awayScore: as,
});

const games: ScheduleGame[] = [
  g(1, "KC", "BUF", 27, 20),
  g(2, "DEN", "KC", 24, 17),
  g(3, "KC", "LV", 10, 10),
  g(4, "KC", "LAC", null, null, true), // final without a score: counts for nothing yet
  g(6, "LAC", "KC", null, null),
  g(1, "SF", "SEA", 30, 3), // someone else's game
];

describe("computeRecord", () => {
  it("counts wins, losses and ties from scored finals, home or away", () => {
    expect(computeRecord(games, "KC")).toEqual({ wins: 1, losses: 1, ties: 1 });
    expect(computeRecord(games, "BUF")).toEqual({ wins: 0, losses: 1, ties: 0 });
    expect(computeRecord(games, "NYJ")).toEqual({ wins: 0, losses: 0, ties: 0 });
    expect(formatRecord({ wins: 9, losses: 7, ties: 0 })).toBe("9-7");
    expect(formatRecord({ wins: 9, losses: 7, ties: 1 })).toBe("9-7-1");
  });
});

describe("buildTeamSchedule", () => {
  it("gives one row per week with byes, results and our-score-first lines", () => {
    const rows = buildTeamSchedule(games, "KC", 6);
    expect(rows.map((r) => r.week)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(rows[0]).toMatchObject({ opponent: "BUF", home: true, result: "W", score: "27-20" });
    expect(rows[1]).toMatchObject({ opponent: "DEN", home: false, result: "L", score: "17-24" });
    expect(rows[2]).toMatchObject({ result: "T", score: "10-10" });
    expect(rows[3]).toMatchObject({ opponent: "LAC", result: null, score: null });
    expect(rows[4]).toMatchObject({ opponent: null, kickoff: null });
    expect(rows[5]).toMatchObject({ opponent: "LAC", home: false, result: null });
  });
});

describe("nextGame", () => {
  it("is the earliest unplayed game from now on, or null when the season is done", () => {
    const now = new Date(Date.UTC(2026, 8, 1));
    expect(nextGame(games, "KC", now)?.week).toBe(6);
    expect(nextGame(games, "SF", now)).toBeNull();
    expect(nextGame(games, "KC", new Date(Date.UTC(2027, 0, 1)))).toBeNull();
  });
});

describe("matchTeams", () => {
  it("matches code, city, nickname or full name, and needs two characters", async () => {
    const { matchTeams } = await import("./queries/search-shared");
    expect(matchTeams("kc").map((t) => t.id)).toEqual(["KC"]);
    expect(matchTeams("chiefs")[0]?.name).toBe("Kansas City Chiefs");
    expect(matchTeams("new york").map((t) => t.id).sort()).toEqual(["NYG", "NYJ"]);
    expect(matchTeams("los angeles ch").map((t) => t.id)).toEqual(["LAC"]);
    expect(matchTeams("k")).toEqual([]);
    expect(matchTeams("zzz")).toEqual([]);
  });
});
