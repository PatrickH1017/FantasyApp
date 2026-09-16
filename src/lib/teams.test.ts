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

describe("conferenceSeeding", () => {
  const rec = (wins: number, losses: number, ties = 0) => ({ wins, losses, ties });
  const t = (id: string, division: string, record: ReturnType<typeof rec>, conference = "AFC") => ({ id, name: id, conference, division, record });
  const teams = [
    t("E1", "East", rec(3, 1)), t("E2", "East", rec(2, 2)), t("E3", "East", rec(1, 3)), t("E4", "East", rec(0, 4)),
    t("N1", "North", rec(4, 0)), t("N2", "North", rec(3, 1)), t("N3", "North", rec(3, 1)), t("N4", "North", rec(1, 3)),
    t("S1", "South", rec(2, 2)), t("S2", "South", rec(2, 2)), t("S3", "South", rec(1, 3)), t("S4", "South", rec(0, 4)),
    t("W1", "West", rec(1, 3)), t("W2", "West", rec(1, 3)), t("W3", "West", rec(0, 4)), t("W4", "West", rec(0, 3, 1)),
    t("X1", "East", rec(4, 0), "NFC"),
  ];

  it("seeds the four division winners first, then three wild cards, and ranks the rest", async () => {
    const { conferenceSeeding, ordinal, winPct } = await import("./teams");
    const s = conferenceSeeding(teams);
    // Division winners in record order: N1 (4-0), E1 (3-1), S1 (2-2, alphabetical over S2), W1 (1-3).
    expect([s.get("N1")!.seed, s.get("E1")!.seed, s.get("S1")!.seed, s.get("W1")!.seed]).toEqual([1, 2, 3, 4]);
    // Wild cards: the best non-winners — N2 and N3 (3-1), then E2/S2 (2-2, alphabetical).
    expect([s.get("N2")!.seed, s.get("N3")!.seed, s.get("E2")!.seed]).toEqual([5, 6, 7]);
    expect(s.get("S2")!.seed).toBeNull();
    expect(s.get("S2")!.rank).toBe(8);
    expect(s.get("W4")!.rank).toBe(13); // 0-3-1 (.125) edges the three 0-4 teams
    expect(s.get("W3")!.rank).toBe(16);
    expect(s.get("W4")!.divisionPlace).toBe(3);
    expect(s.get("X1")).toEqual({ seed: 1, rank: 1, divisionPlace: 1 });
    expect(winPct(rec(0, 3, 1))).toBeCloseTo(0.125);
    expect(winPct(rec(0, 0))).toBe(0);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
  });
});

describe("currentNflWeek", () => {
  it("is the first week still in play, or the last week once the season is done", async () => {
    const { currentNflWeek } = await import("./teams");
    const wk = (week: number, day: number) => ({ week, kickoff: new Date(Date.UTC(2026, 8, day, 17)) });
    const games = [wk(1, 10), wk(1, 13), wk(2, 17), wk(2, 20), wk(3, 27)];
    expect(currentNflWeek(games, new Date(Date.UTC(2026, 8, 1)))).toBe(1);
    expect(currentNflWeek(games, new Date(Date.UTC(2026, 8, 13, 19)))).toBe(1); // Sunday, games on
    expect(currentNflWeek(games, new Date(Date.UTC(2026, 8, 15)))).toBe(2); // Tuesday after
    expect(currentNflWeek(games, new Date(Date.UTC(2026, 9, 30)))).toBe(3); // season over
    expect(currentNflWeek([], new Date())).toBeNull();
  });
});
