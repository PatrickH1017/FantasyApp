import { describe, expect, it } from "vitest";
import { matchArticleToPlayers } from "./news";
import type { EspnArticle } from "@/lib/espn";

const article = (athletes: EspnArticle["athletes"]): EspnArticle => ({
  id: "1",
  type: "HeadlineNews",
  headline: "h",
  description: null,
  published: "2026-09-11T10:00:00Z",
  url: null,
  athletes,
});

describe("matchArticleToPlayers", () => {
  const byEspnId = new Map([["100", { id: "p1", espnId: "100", searchName: "tuatagovailoa" }]]);
  const byName = new Map([["kylepitts", { id: "p2", espnId: null, searchName: "kylepitts" }]]);

  it("matches by ESPN id first, then by normalized name", () => {
    const matched = matchArticleToPlayers(
      article([
        { espnId: "100", name: "Tua Tagovailoa" },
        { espnId: "999", name: "Kyle Pitts Sr." },
        { espnId: "998", name: "Nobody Known" },
      ]),
      byEspnId,
      byName,
      3,
    );
    expect(matched.map((m) => m.id)).toEqual(["p1", "p2"]);
  });

  it("caps the number of players per article and de-dupes", () => {
    const matched = matchArticleToPlayers(
      article([
        { espnId: "100", name: "Tua Tagovailoa" },
        { espnId: "100", name: "Tua Tagovailoa" },
        { espnId: "999", name: "Kyle Pitts" },
      ]),
      byEspnId,
      byName,
      1,
    );
    expect(matched.map((m) => m.id)).toEqual(["p1"]);
  });
});
