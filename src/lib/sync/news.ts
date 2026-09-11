// Hourly job: match ESPN headlines to tracked players and post them as threads.
//
// Matching order: ESPN athlete id (Sleeper stores espn_id for ~25% of players), then a
// normalized full-name match against Sleeper's search_full_name. Name matches are only
// trusted when exactly one tracked player has that name.

import { env } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { SEEDABLE_ARTICLE_TYPES, fetchNflNews, type EspnArticle } from "@/lib/espn";
import { normalizePersonName } from "@/lib/format";
import { buildNewsSeed } from "@/lib/sync/seeds";
import { insertSeeds } from "@/lib/sync/shared";

export type SyncNewsResult = {
  skipped: boolean;
  articles: number;
  matchedArticles: number;
  seeded: number;
  durationMs: number;
};

/** Ignore anything older than this on a fresh run so pages don't fill with stale headlines. */
const MAX_ARTICLE_AGE_MS = 72 * 60 * 60 * 1000;

type Matchable = { id: string; espnId: string | null; searchName: string | null };

/** Exported for tests: which tracked players an article should be posted under. */
export function matchArticleToPlayers(
  article: EspnArticle,
  byEspnId: Map<string, Matchable>,
  byName: Map<string, Matchable>,
  maxPlayers: number,
): Matchable[] {
  const matched: Matchable[] = [];
  for (const athlete of article.athletes) {
    const player =
      byEspnId.get(athlete.espnId) ?? byName.get(normalizePersonName(athlete.name));
    if (player && !matched.some((m) => m.id === player.id)) {
      matched.push(player);
      if (matched.length >= maxPlayers) break;
    }
  }
  return matched;
}

export async function syncNews(now: Date = new Date()): Promise<SyncNewsResult> {
  const started = Date.now();
  const skip = (articles = 0): SyncNewsResult => ({
    skipped: true,
    articles,
    matchedArticles: 0,
    seeded: 0,
    durationMs: Date.now() - started,
  });
  if (!env.seedEspnNews) return skip();

  const articles = (await fetchNflNews(50)).filter(
    (a) =>
      SEEDABLE_ARTICLE_TYPES.has(a.type) &&
      a.athletes.length > 0 &&
      now.getTime() - new Date(a.published).getTime() <= MAX_ARTICLE_AGE_MS,
  );
  if (articles.length === 0) return skip(0);

  const espnIds = [...new Set(articles.flatMap((a) => a.athletes.map((x) => x.espnId)))];
  const names = [...new Set(articles.flatMap((a) => a.athletes.map((x) => normalizePersonName(x.name))))];

  const players = await prisma.player.findMany({
    where: {
      isTracked: true,
      OR: [{ espnId: { in: espnIds } }, { searchName: { in: names } }],
    },
    select: { id: true, espnId: true, searchName: true },
  });

  const byEspnId = new Map<string, Matchable>();
  const nameCounts = new Map<string, number>();
  for (const p of players) {
    if (p.espnId) byEspnId.set(p.espnId, p);
    if (p.searchName) nameCounts.set(p.searchName, (nameCounts.get(p.searchName) ?? 0) + 1);
  }
  const byName = new Map<string, Matchable>();
  for (const p of players) {
    if (p.searchName && nameCounts.get(p.searchName) === 1) byName.set(p.searchName, p);
  }

  let matchedArticles = 0;
  const seeds = articles.flatMap((article) => {
    const matched = matchArticleToPlayers(article, byEspnId, byName, env.espnMaxPlayersPerArticle);
    if (matched.length > 0) matchedArticles++;
    return matched.map((p) => buildNewsSeed(article, p.id));
  });
  const seeded = await insertSeeds(seeds);

  return {
    skipped: false,
    articles: articles.length,
    matchedArticles,
    seeded,
    durationMs: Date.now() - started,
  };
}
