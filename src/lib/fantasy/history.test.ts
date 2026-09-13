import { describe, expect, it } from "vitest";
import { normalizeImportedRows, pointsLabel, recordLabel, seasonHypeLine, sortImportedTable, validateImportedSeason, type ImportedTeamRow } from "./history";

const row = (teamId: string, over: Partial<ImportedTeamRow> = {}): ImportedTeamRow => ({
  teamId,
  name: teamId.toUpperCase(),
  wins: null,
  losses: null,
  ties: null,
  pointsFor: null,
  pointsAgainst: null,
  finalRank: null,
  madePlayoffs: null,
  isChampion: false,
  ...over,
});
const opts = { currentYear: 2026, leagueTeamIds: ["a", "b", "c", "d"] };

describe("validateImportedSeason", () => {
  it("accepts a season with everything blank except the champion", () => {
    expect(validateImportedSeason(2023, [row("a", { isChampion: true }), row("b"), row("c")], opts)).toBeNull();
  });
  it("accepts a fully filled season", () => {
    const rows = [
      row("a", { wins: 10, losses: 4, ties: 0, pointsFor: 1500.5, pointsAgainst: 1300, finalRank: 1, madePlayoffs: true, isChampion: true }),
      row("b", { wins: 4, losses: 10, ties: 0, pointsFor: 1200, pointsAgainst: 1400.25, finalRank: 2, madePlayoffs: true }),
    ];
    expect(validateImportedSeason(2022, rows, opts)).toBeNull();
  });
  it("rejects bad years, unknown franchises, duplicates", () => {
    expect(validateImportedSeason(1980, [row("a"), row("b")], opts)).toMatch(/Year/);
    expect(validateImportedSeason(2027, [row("a"), row("b")], opts)).toMatch(/Year/);
    expect(validateImportedSeason(2020, [row("a"), row("zz")], opts)).toMatch(/isn't a franchise/);
    expect(validateImportedSeason(2020, [row("a"), row("a")], opts)).toMatch(/twice/);
    expect(validateImportedSeason(2020, [row("a")], opts)).toMatch(/two teams/);
  });
  it("rejects nonsense numbers but not blanks", () => {
    expect(validateImportedSeason(2020, [row("a", { wins: -1 }), row("b")], opts)).toMatch(/Wins/);
    expect(validateImportedSeason(2020, [row("a", { wins: 2.5 }), row("b")], opts)).toMatch(/Wins/);
    expect(validateImportedSeason(2020, [row("a", { pointsFor: -3 }), row("b")], opts)).toMatch(/Points for/);
    expect(validateImportedSeason(2020, [row("a", { wins: 7, losses: null }), row("b")], opts)).toBeNull();
  });
  it("keeps ranks unique and in range, and one champion who finished first", () => {
    expect(validateImportedSeason(2020, [row("a", { finalRank: 1 }), row("b", { finalRank: 1 })], opts)).toMatch(/both finish 1st/);
    expect(validateImportedSeason(2020, [row("a", { finalRank: 3 }), row("b")], opts)).toMatch(/from 1 to 2/);
    expect(validateImportedSeason(2020, [row("a", { isChampion: true }), row("b", { isChampion: true })], opts)).toMatch(/Only one/);
    expect(validateImportedSeason(2020, [row("a", { isChampion: true, finalRank: 2 }), row("b")], opts)).toMatch(/finished 1st/);
    expect(validateImportedSeason(2020, [row("a", { isChampion: true, madePlayoffs: false }), row("b")], opts)).toMatch(/made the playoffs/);
  });
});

describe("normalizeImportedRows", () => {
  it("fills in what being champion implies", () => {
    const [a, b] = normalizeImportedRows([row("a", { name: "  Champs ", isChampion: true }), row("b", { finalRank: 3 })]);
    expect(a).toMatchObject({ name: "Champs", finalRank: 1, madePlayoffs: true });
    expect(b).toMatchObject({ finalRank: 3, madePlayoffs: null });
  });
});

describe("labels and ordering", () => {
  it("shows N/A for unknowns", () => {
    expect(recordLabel({ wins: 10, losses: 4, ties: 0 })).toBe("10-4");
    expect(recordLabel({ wins: 10, losses: 4, ties: 1 })).toBe("10-4-1");
    expect(recordLabel({ wins: null, losses: 4, ties: null })).toBe("N/A");
    expect(pointsLabel(1234.56)).toBe("1234.6");
    expect(pointsLabel(null)).toBe("N/A");
  });
  it("orders by rank, then record, then points; unknowns last", () => {
    const sorted = sortImportedTable([
      { name: "no-info", finalRank: null, wins: null, losses: null, pointsFor: null },
      { name: "second", finalRank: 2, wins: 8, losses: 6, pointsFor: 1000 },
      { name: "good-record", finalRank: null, wins: 12, losses: 2, pointsFor: 900 },
      { name: "first", finalRank: 1, wins: 8, losses: 6, pointsFor: 1100 },
      { name: "same-record-more-points", finalRank: null, wins: 12, losses: 2, pointsFor: 950 },
    ]);
    expect(sorted.map((r) => r.name)).toEqual(["first", "second", "same-record-more-points", "good-record", "no-info"]);
  });
});

describe("seasonHypeLine", () => {
  it("makes the first season the first season", () => {
    const line = seasonHypeLine({ seasonNumber: 1, leagueName: "The Boys League", champions: 0 });
    expect(line).toContain("first season in The Boys League history");
  });

  it("counts the names on the trophy, and marks every fifth year", () => {
    expect(seasonHypeLine({ seasonNumber: 3, leagueName: "X", champions: 1 })).toContain("one name on the trophy");
    expect(seasonHypeLine({ seasonNumber: 4, leagueName: "X", champions: 3 })).toContain("3 names on the trophy");
    expect(seasonHypeLine({ seasonNumber: 5, leagueName: "X", champions: 4 })).toContain("5 seasons of X");
  });

  it("doesn't claim a champion a league hasn't had", () => {
    expect(seasonHypeLine({ seasonNumber: 2, leagueName: "X", champions: 0 })).toContain("still unclaimed");
  });
});
