import { describe, expect, it } from "vitest";
import {
  INJURY_NEWS_MAX_AGE_MS,
  buildInjurySeeds,
  buildIntroSeed,
  buildNewsSeed,
  buildTeamChangeSeed,
  buildTeamSeasonSeed,
  buildTrendingSeed,
  type PlayerSnapshot,
} from "./seeds";

const NOW = new Date("2026-09-11T12:00:00Z");

function player(overrides: Partial<PlayerSnapshot> = {}): PlayerSnapshot {
  return {
    id: "1",
    name: "Test Player",
    team: "BUF",
    position: "RB",
    injuryStatus: null,
    injuryBodyPart: null,
    injuryNotes: null,
    newsUpdatedAt: null,
    depthChartOrder: 1,
    ...overrides,
  };
}

describe("buildInjurySeeds", () => {
  it("posts when a player picks up a designation", () => {
    const next = player({ injuryStatus: "Questionable", injuryBodyPart: "Knee", newsUpdatedAt: NOW });
    const seeds = buildInjurySeeds(player(), next, NOW);
    expect(seeds).toHaveLength(1);
    expect(seeds[0].seedKey).toBe(`injury:1:Questionable:${NOW.getTime()}`);
    expect(seeds[0].title).toContain("Questionable");
    expect(seeds[0].title).toContain("Knee");
  });

  it("is a no-op when nothing changed", () => {
    const same = player({ injuryStatus: "Out", injuryBodyPart: "Ankle", newsUpdatedAt: NOW });
    expect(buildInjurySeeds(same, same, NOW)).toEqual([]);
  });

  it("posts on first sync (no previous row) only when the news is recent", () => {
    const fresh = player({ injuryStatus: "IR", newsUpdatedAt: NOW });
    expect(buildInjurySeeds(null, fresh, NOW)).toHaveLength(1);

    const stale = player({
      injuryStatus: "IR",
      newsUpdatedAt: new Date(NOW.getTime() - INJURY_NEWS_MAX_AGE_MS - 1),
    });
    expect(buildInjurySeeds(null, stale, NOW)).toEqual([]);
  });

  it("posts a cleared thread once per day when a designation goes away", () => {
    const prev = player({ injuryStatus: "Questionable" });
    const seeds = buildInjurySeeds(prev, player(), NOW);
    expect(seeds).toHaveLength(1);
    expect(seeds[0].seedKey).toBe("injury-cleared:1:2026-09-11");
  });
});

describe("buildTeamChangeSeed", () => {
  it("ignores first sync and unchanged teams", () => {
    expect(buildTeamChangeSeed(null, player(), NOW)).toBeNull();
    expect(buildTeamChangeSeed(player(), player(), NOW)).toBeNull();
  });

  it("describes trades, signings and releases", () => {
    expect(buildTeamChangeSeed(player({ team: "BUF" }), player({ team: "KC" }), NOW)?.title).toContain(
      "Kansas City Chiefs",
    );
    // Both clubs are tagged, the new one first, so the move shows on both team pages.
    expect(buildTeamChangeSeed(player({ team: "BUF" }), player({ team: "KC" }), NOW)?.teamIds).toEqual(["KC", "BUF"]);
    expect(buildTeamChangeSeed(player({ team: null }), player({ team: "KC" }), NOW)?.teamIds).toEqual(["KC"]);
    expect(buildTeamChangeSeed(player({ team: "BUF" }), player({ team: null }), NOW)?.teamIds).toEqual(["BUF"]);
    expect(buildTeamChangeSeed(player({ team: null }), player({ team: "KC" }), NOW)?.title).toContain(
      "signs with",
    );
    expect(buildTeamChangeSeed(player({ team: "BUF" }), player({ team: null }), NOW)?.title).toContain(
      "released",
    );
  });
});

describe("other seeds", () => {
  it("intro seed key is stable per player", () => {
    expect(buildIntroSeed(player()).seedKey).toBe("intro:1");
  });

  it("team season thread is one per team per year, about the team and no player", () => {
    const seed = buildTeamSeasonSeed({ id: "KC", name: "Kansas City Chiefs" }, 2026);
    expect(seed.seedKey).toBe("team-season:KC:2026");
    expect(seed.playerId).toBeNull();
    expect(seed.teamIds).toEqual(["KC"]);
    expect(seed.title).toBe("Kansas City Chiefs — 2026 season thread");
  });

  it("trending seed is once per player per UTC day", () => {
    const a = buildTrendingSeed(player(), 1, 1000, NOW);
    const b = buildTrendingSeed(player(), 3, 2000, new Date("2026-09-11T23:59:00Z"));
    expect(a.seedKey).toBe(b.seedKey);
    expect(a.title).toContain("#1");
  });

  it("news seed uses the article publish time and links the source", () => {
    const seed = buildNewsSeed(
      {
        id: "42",
        type: "HeadlineNews",
        headline: "Player ruled out",
        description: "He is out.",
        published: "2026-09-11T10:00:00Z",
        url: "https://example.com/story",
        athletes: [],
      },
      "1",
    );
    expect(seed.seedKey).toBe("espn:42:1");
    expect(seed.createdAt?.toISOString()).toBe("2026-09-11T10:00:00.000Z");
    expect(seed.sourceUrl).toBe("https://example.com/story");
    expect(seed.body).toContain("He is out.");
  });
});
