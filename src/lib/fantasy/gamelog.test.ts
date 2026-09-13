import { describe, expect, it } from "vitest";
import { buildGameLog, pointsUnderPresets, statCategories, summarizeLine, totalPoints, type ScheduleGame } from "./gamelog";

describe("summarizeLine", () => {
  it("reads the way each position's card does", () => {
    expect(summarizeLine("QB", { passingYards: 300, passingTd: 2, interception: 1, rushingYards: 25 })).toBe("300 pass yds, 2 TD, 1 INT, 25 rush yds");
    expect(summarizeLine("RB", { rushingYards: 80, rushingTd: 1, reception: 4, receivingYards: 30 })).toBe("80 rush yds, 1 TD, 4 rec, 30 yds");
    expect(summarizeLine("WR", { reception: 7, receivingYards: 110, receivingTd: 1, fumbleLost: 1 })).toBe("7 rec, 110 yds, 1 TD, 1 fum lost");
    expect(summarizeLine("K", { fgMadeShort: 1, fgMadeLong: 1, fgMissed: 1, xpMade: 3 })).toBe("2/3 FG, 1 from 50+, 3 XP");
    expect(summarizeLine("DEF", { pointsAllowed: 17, sack: 3, defInterception: 1, defTd: 1 })).toBe("17 pts allowed, 3 sk, 1 INT, 1 TD");
  });
  it("says DNP for an empty week", () => {
    expect(summarizeLine("WR", {})).toBe("DNP");
  });
});

describe("buildGameLog", () => {
  const schedule: ScheduleGame[] = [
    { week: 1, homeTeam: "BUF", awayTeam: "KC", kickoff: new Date("2026-09-10"), isOver: true },
    { week: 1, homeTeam: "SEA", awayTeam: "NE", kickoff: new Date("2026-09-10"), isOver: true },
    { week: 2, homeTeam: "MIA", awayTeam: "BUF", kickoff: new Date("2026-09-17"), isOver: false },
    { week: 2, homeTeam: "KC", awayTeam: "SEA", kickoff: new Date("2026-09-17"), isOver: false },
    // week 3: BUF is off
    { week: 3, homeTeam: "KC", awayTeam: "NE", kickoff: new Date("2026-09-24"), isOver: false },
  ];
  const lines = new Map([[1, { line: { reception: 4, receivingYards: 50 }, simulated: false, source: "sportsdataio" }]]);

  it("lists every week with the opponent, marks the bye, and only fills played weeks", () => {
    const rows = buildGameLog({ team: "BUF", position: "WR", schedule, lines, weeks: 4 });
    expect(rows.map((r) => r.opponent)).toEqual(["vs KC", "@ MIA", "BYE", null]);
    expect(rows.map((r) => r.bye)).toEqual([false, false, true, false]);
    expect(rows[0]).toMatchObject({ played: true, isOver: true, summary: "4 rec, 50 yds", points: { standard: 5, halfPpr: 7, ppr: 9 }, source: "sportsdataio" });
    expect(rows[1]).toMatchObject({ played: false, isOver: false, summary: null, points: null });
    expect(rows[2].isOver).toBe(true);
  });
  it("a free agent has no opponents but still keeps his lines", () => {
    const rows = buildGameLog({ team: null, position: "WR", schedule, lines, weeks: 2 });
    expect(rows.map((r) => r.opponent)).toEqual([null, null]);
    expect(rows[0].played).toBe(true);
  });
});

describe("points and totals", () => {
  it("scores under the three presets and sums only the played weeks", () => {
    const p = pointsUnderPresets({ reception: 4, receivingYards: 50 });
    expect(p).toEqual({ standard: 5, halfPpr: 7, ppr: 9 });
    const base = { opponent: null, bye: false, isOver: true, kickoff: null, simulated: false, source: null, projected: null };
    const rows = [
      { ...base, week: 1, played: true, summary: "x", points: p },
      { ...base, week: 2, played: true, summary: "DNP", points: { standard: 0, halfPpr: 0, ppr: 0 } },
      { ...base, week: 3, played: false, summary: null, points: null },
    ];
    expect(totalPoints(rows)).toEqual({ standard: 5, halfPpr: 7, ppr: 9, games: 1 });
  });
});

describe("statCategories", () => {
  it("lists a position's stats in the order the summary writes them", () => {
    expect(statCategories("QB").slice(0, 3)).toEqual(["pass yds", "pass TD", "INT"]);
    expect(statCategories("WR")[0]).toBe("receptions");
    expect(statCategories("DEF")).toContain("points allowed");
  });

  it("only a defense has no fumbles-lost line, and an unknown position still says something", () => {
    expect(statCategories("DEF")).not.toContain("fumbles lost");
    expect(statCategories("K")).toContain("fumbles lost");
    expect(statCategories("LB").length).toBeGreaterThan(0);
  });
});
