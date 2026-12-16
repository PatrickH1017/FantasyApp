import { describe, expect, it } from "vitest";
import {
  OFFICIAL_KINDS,
  OFFICIAL_SEED_PREFIXES,
  SEED_FLAIR,
  pickLatestNews,
  playerUpdateLine,
  seedKind,
  type SeedKind,
} from "./seed-kinds";

describe("pickLatestNews", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const post = (title: string, kind: SeedKind, hoursAgo: number) => ({
    title,
    seedKind: kind,
    createdAt: new Date(now.getTime() - hoursAgo * 60 * 60 * 1000),
  });
  const titles = (posts: ReturnType<typeof post>[], limit = 5) => pickLatestNews(posts, limit, now).map((p) => p.title);

  it("puts this week's injuries and trades ahead of newer headlines and clearances", () => {
    const posts = [
      post("cleared", "injury-cleared", 1),
      post("headline", "news", 2),
      post("trade", "team", 30),
      post("injury", "injury", 20),
    ];
    expect(titles(posts)).toEqual(["injury", "trade", "cleared", "headline"]);
  });

  it("shows at most two off-the-injury-report posts", () => {
    const posts = [
      post("cleared 1", "injury-cleared", 1),
      post("cleared 2", "injury-cleared", 2),
      post("cleared 3", "injury-cleared", 3),
      post("headline", "news", 4),
    ];
    expect(titles(posts)).toEqual(["cleared 1", "cleared 2", "headline"]);
  });

  it("doesn't pin an injury from months ago above today's news", () => {
    const posts = [post("old injury", "injury", 24 * 90), post("headline", "news", 3)];
    expect(titles(posts)).toEqual(["headline", "old injury"]);
  });

  it("shows a headline once and stops at the limit", () => {
    const posts = [post("same story", "news", 1), post("same story", "news", 2), post("another", "news", 3), post("third", "news", 4)];
    expect(titles(posts, 2)).toEqual(["same story", "another"]);
  });
});

describe("playerUpdateLine", () => {
  it("drops the name and the injury-report prefix", () => {
    expect(playerUpdateLine("Injury report: Tony Pollard listed as Questionable (Finger)", "Tony Pollard")).toBe(
      "Listed as Questionable (Finger)",
    );
    expect(playerUpdateLine("Tank Dell is off the injury report", "Tank Dell")).toBe("Off the injury report");
    expect(playerUpdateLine("Davante Adams signs with the Rams", "Davante Adams")).toBe("Signs with the Rams");
  });

  it("leaves a headline that doesn't start with the name alone", () => {
    const headline = "Commanders keep NFC East hopes alive with win over Giants";
    expect(playerUpdateLine(headline, "Jayden Daniels")).toBe(headline);
    expect(playerUpdateLine("Puka Nacua's knee is improving", "Puka Nacua")).toBe("Puka Nacua's knee is improving");
  });
});

describe("seedKind", () => {
  it("reads the kind off the seedKey prefix", () => {
    expect(seedKind("injury:123:Questionable:1700000000")).toBe("injury");
    expect(seedKind("injury-cleared:123:2026-09-11")).toBe("injury-cleared");
    expect(seedKind("team:123:KC:2026-09-11")).toBe("team");
    expect(seedKind("team-season:KC:2026")).toBe("team-season");
    expect(seedKind("espn:987:123")).toBe("news");
    expect(seedKind("trending-add:123:2026-09-11")).toBe("trending");
    expect(seedKind("intro:123")).toBe("intro");
  });

  it("is null for user threads and unknown keys", () => {
    expect(seedKind(null)).toBeNull();
    expect(seedKind(undefined)).toBeNull();
    expect(seedKind("")).toBeNull();
    expect(seedKind("something-else:1")).toBeNull();
  });

  it("only the event-like kinds count as official", () => {
    expect(OFFICIAL_KINDS).toEqual(["injury", "injury-cleared", "team", "news"]);
    expect(OFFICIAL_SEED_PREFIXES).toEqual(["injury-cleared:", "injury:", "team:", "espn:"]);
    for (const kind of OFFICIAL_KINDS) expect(SEED_FLAIR[kind].official).toBe(true);
    expect(SEED_FLAIR.trending.official).toBe(false);
    expect(SEED_FLAIR.intro.official).toBe(false);
    expect(SEED_FLAIR["team-season"].official).toBe(false);
  });
});
