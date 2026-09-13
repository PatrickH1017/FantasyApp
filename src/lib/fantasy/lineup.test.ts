import { describe, expect, it } from "vitest";
import { bestLineup, defaultLineup, lineupTotals, slotAccepts, sortLineup, validateLineup, type LineupPlayer } from "./lineup";
import { SCORING_PRESETS, scoreStatLine, statLineFromRow, statRowFromLine } from "./scoring";
import { seedFrom, seededRandom, simulateStatLine, strengthOf } from "./simulate";

const slots = { qbSlots: 1, rbSlots: 2, wrSlots: 2, teSlots: 1, flexSlots: 1, kSlots: 1, defSlots: 1, benchSlots: 6, irSlots: 1 };
const p = (id: string, position: string, searchRank: number | null, injuryStatus: string | null = null): LineupPlayer => ({ id, position, searchRank, injuryStatus });
const roster = [
  p("qb1", "QB", 10),
  p("qb2", "QB", 80),
  p("rb1", "RB", 5),
  p("rb2", "RB", 30),
  p("rb3", "RB", 60),
  p("wr1", "WR", 8),
  p("wr2", "WR", 40),
  p("wr3", "WR", 20, "Out"),
  p("te1", "TE", 50),
  p("te2", "TE", 150),
  p("k1", "K", 120),
  p("def1", "DEF", 1005),
];

describe("defaultLineup", () => {
  it("starts the best by rank, flexes the best leftover, benches the rest and the injured", () => {
    const lineup = new Map(defaultLineup(roster, slots).map((a) => [a.playerId, a.slot]));
    expect(lineup.get("qb1")).toBe("QB");
    expect(lineup.get("qb2")).toBe("BN");
    expect(lineup.get("rb1")).toBe("RB");
    expect(lineup.get("rb2")).toBe("RB");
    expect(lineup.get("wr1")).toBe("WR");
    expect(lineup.get("wr2")).toBe("WR");
    expect(lineup.get("te1")).toBe("TE");
    // rb3 (rank 60) beats te2 (150) for the flex; wr3 is Out so he sits.
    expect(lineup.get("rb3")).toBe("FLEX");
    expect(lineup.get("te2")).toBe("BN");
    expect(lineup.get("wr3")).toBe("BN");
    expect(lineup.get("k1")).toBe("K");
    expect(lineup.get("def1")).toBe("DEF");
    expect(lineup.size).toBe(roster.length);
  });

  it("leaves starting slots empty rather than starting the wrong position", () => {
    const thin = [p("qb1", "QB", 1), p("wr1", "WR", 2)];
    const lineup = defaultLineup(thin, slots);
    expect(lineup).toEqual([
      { playerId: "qb1", slot: "QB" },
      { playerId: "wr1", slot: "WR" },
    ]);
  });
});

describe("validateLineup", () => {
  const good = defaultLineup(roster, slots);
  it("accepts the default", () => {
    expect(validateLineup(good, roster, slots)).toBeNull();
  });
  it("rejects a position in the wrong slot", () => {
    const bad = good.map((a) => (a.playerId === "qb2" ? { ...a, slot: "RB" as const } : a));
    expect(validateLineup(bad, roster, slots)).toMatch(/can't start at RB/);
  });
  it("rejects too many in a slot", () => {
    const bad = good.map((a) => (a.playerId === "rb3" ? { ...a, slot: "RB" as const } : a));
    expect(validateLineup(bad, roster, slots)).toMatch(/Too many players at RB/);
  });
  it("only lets a ruled-out player onto IR", () => {
    const ok = good.map((a) => (a.playerId === "wr3" ? { ...a, slot: "IR" as const } : a));
    expect(validateLineup(ok, roster, slots)).toBeNull();
    const bad = good.map((a) => (a.playerId === "wr2" ? { ...a, slot: "IR" as const } : a));
    expect(validateLineup(bad, roster, slots)).toMatch(/ruled out/);
  });
  it("needs every rostered player exactly once, and nobody else", () => {
    expect(validateLineup(good.slice(1), roster, slots)).toMatch(/Every rostered player/);
    expect(validateLineup([...good, { playerId: "qb1", slot: "BN" }], roster, slots)).toMatch(/twice/);
    expect(validateLineup([...good, { playerId: "ghost", slot: "BN" }], roster, slots)).toMatch(/isn't on this roster/);
  });
  it("a QB can flex nowhere; RB/WR/TE can; K and D/ST only fit their own slot", () => {
    expect(slotAccepts("FLEX", { position: "QB", injuryStatus: null })).toBe(false);
    expect(slotAccepts("FLEX", { position: "TE", injuryStatus: null })).toBe(true);
    expect(slotAccepts("FLEX", { position: "DEF", injuryStatus: null })).toBe(false);
    expect(slotAccepts("K", { position: "K", injuryStatus: null })).toBe(true);
    expect(slotAccepts("DEF", { position: "K", injuryStatus: null })).toBe(false);
    const bad = good.map((a) => (a.playerId === "def1" ? { ...a, slot: "FLEX" as const } : a));
    expect(validateLineup(bad, roster, slots)).toMatch(/can't start at FLEX/);
  });
});

describe("lineupTotals / sortLineup", () => {
  it("sums starters and bench separately, to cents", () => {
    const totals = lineupTotals([
      { slot: "QB", points: 20.1 },
      { slot: "FLEX", points: 10.25 },
      { slot: "BN", points: 30 },
      { slot: "IR", points: null },
    ]);
    expect(totals).toEqual({ starters: 30.35, bench: 30 });
  });
  it("orders starters by slot, then bench, then IR", () => {
    const sorted = sortLineup([
      { slot: "BN" as const, player: { searchRank: 1 } },
      { slot: "FLEX" as const, player: { searchRank: 9 } },
      { slot: "QB" as const, player: { searchRank: 50 } },
      { slot: "IR" as const, player: { searchRank: 2 } },
      { slot: "RB" as const, player: { searchRank: 30 } },
      { slot: "RB" as const, player: { searchRank: 3 } },
    ]);
    expect(sorted.map((e) => `${e.slot}${e.player.searchRank}`)).toEqual(["QB50", "RB3", "RB30", "FLEX9", "BN1", "IR2"]);
  });
});

describe("stat rows ↔ stat lines", () => {
  it("round-trips through the column names", () => {
    const line = { passingYards: 250, passingTd: 2, reception: 4, fumbleLost: 1 };
    const row = statRowFromLine(line);
    expect(row.passingTds).toBe(2);
    expect(row.receptions).toBe(4);
    expect(row.rushingTds).toBe(0);
    expect(row.pointsAllowed).toBeNull();
    expect(statLineFromRow(row)).toMatchObject(line);
  });
  it("stores a defense's raw points allowed and derives the tier when read back", () => {
    const row = statRowFromLine({ sack: 2, pointsAllowed: 17 });
    expect(row.sacks).toBe(2);
    expect(row.pointsAllowed).toBe(17);
    const line = statLineFromRow(row);
    expect(line.pointsAllowed14to20).toBe(1);
    expect(line.pointsAllowed7to13).toBeUndefined();
  });
});

describe("simulateStatLine", () => {
  it("is deterministic for the same seed and different for another", () => {
    const qb = { position: "QB", searchRank: 5 };
    const a = simulateStatLine(qb, seedFrom("p1", 2026, 3));
    expect(simulateStatLine(qb, seedFrom("p1", 2026, 3))).toEqual(a);
    expect(simulateStatLine(qb, seedFrom("p1", 2026, 4))).not.toEqual(a);
  });
  it("gives a ruled-out player nothing", () => {
    expect(simulateStatLine({ position: "RB", searchRank: 1, injuryStatus: "Out" }, 42)).toEqual({});
    expect(simulateStatLine({ position: "RB", searchRank: 1, injuryStatus: "IR" }, 42)).toEqual({});
  });
  it("better players average more points, in a realistic range", () => {
    const rules = SCORING_PRESETS.halfPpr.rules;
    const avg = (position: string, rank: number) => {
      let total = 0;
      for (let w = 1; w <= 300; w++) total += scoreStatLine(simulateStatLine({ position, searchRank: rank }, seedFrom(position, rank, w)), rules);
      return total / 300;
    };
    const qb1 = avg("QB", 1);
    const rb1 = avg("RB", 1);
    const wr1 = avg("WR", 1);
    const te1 = avg("TE", 1);
    expect(qb1).toBeGreaterThan(20);
    expect(qb1).toBeLessThan(32);
    expect(rb1).toBeGreaterThan(14);
    expect(rb1).toBeLessThan(25);
    expect(wr1).toBeGreaterThan(12);
    expect(te1).toBeGreaterThan(7);
    expect(avg("RB", 300)).toBeLessThan(7);
    expect(avg("WR", 30)).toBeGreaterThan(avg("WR", 200));
    const k = avg("K", 120);
    const def = avg("DEF", 1010);
    expect(k).toBeGreaterThan(5);
    expect(k).toBeLessThan(11);
    expect(def).toBeGreaterThan(4);
    expect(def).toBeLessThan(10);
  });
  it("strength shrinks with rank and bottoms out", () => {
    expect(strengthOf(1)).toBeGreaterThan(strengthOf(100));
    expect(strengthOf(1000)).toBe(0.35);
    expect(strengthOf(null)).toBe(strengthOf(400));
  });
  it("the PRNG stays in [0, 1)", () => {
    const r = seededRandom(7);
    for (let i = 0; i < 1000; i++) {
      const x = r();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe("bestLineup", () => {
  const slots = { qbSlots: 1, rbSlots: 2, wrSlots: 2, teSlots: 1, flexSlots: 1, kSlots: 1, defSlots: 1, benchSlots: 5, irSlots: 1 };
  const p = (id: string, position: string, searchRank: number, injuryStatus: string | null = null) => ({ id, position, searchRank, injuryStatus });

  it("starts the highest-valued player at every slot and flexes the best of the rest", () => {
    const roster = [p("qb1", "QB", 20), p("rb1", "RB", 5), p("rb2", "RB", 30), p("rb3", "RB", 40), p("wr1", "WR", 10), p("wr2", "WR", 12), p("te1", "TE", 50), p("k1", "K", 90), p("d1", "DEF", 95)];
    const points: Record<string, number> = { rb3: 30, rb1: 25, rb2: 5, wr1: 20, wr2: 4, te1: 3, qb1: 28, k1: 9, d1: 7 };
    const out = new Map(bestLineup(roster, slots, (pl) => points[pl.id] ?? 0).map((a) => [a.playerId, a.slot]));
    // rb3 outscores rb2 despite the worse rank, so it starts and rb2 sits.
    expect(out.get("rb1")).toBe("RB");
    expect(out.get("rb3")).toBe("RB");
    // Fixed slots fill first, so the leftover RB takes FLEX rather than displacing the TE.
    expect(out.get("te1")).toBe("TE");
    expect(out.get("wr1")).toBe("WR");
    expect(out.get("wr2")).toBe("WR");
    expect(out.get("rb2")).toBe("FLEX");
  });

  it("leaves IR alone and never breaks the rules it was given", () => {
    const roster = [p("qb1", "QB", 1), p("rb1", "RB", 2), p("rb2", "RB", 3), p("wr1", "WR", 4), p("wr2", "WR", 5), p("te1", "TE", 6), p("k1", "K", 7), p("d1", "DEF", 8), p("hurt", "RB", 9, "Out")];
    const assignments = bestLineup(roster, slots, (pl) => -(pl.searchRank ?? 9999), new Set(["hurt"]));
    expect(assignments.find((a) => a.playerId === "hurt")?.slot).toBe("IR");
    expect(validateLineup(assignments, roster, slots)).toBeNull();
  });

  it("falls back to rank when every player is worth the same", () => {
    const roster = [p("rb1", "RB", 1), p("rb2", "RB", 2), p("rb3", "RB", 3), p("qb1", "QB", 4)];
    const out = new Map(bestLineup(roster, slots, () => 0).map((a) => [a.playerId, a.slot]));
    expect(out.get("rb1")).toBe("RB");
    expect(out.get("rb2")).toBe("RB");
    expect(out.get("rb3")).toBe("FLEX");
  });
});
