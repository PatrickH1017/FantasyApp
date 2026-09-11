// ESPN's public (undocumented, key-less) NFL news feed. It is the only free source found
// that tags headlines with the athletes they're about, which is exactly what per-player
// seeding needs. Because it is unofficial it can change without notice — every caller
// treats a failure here as "no news this run", never as a fatal error, and the whole
// source can be switched off with SEED_ESPN_NEWS=false.

const NEWS_URL = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/news";

export type EspnArticle = {
  id: string;
  /** "HeadlineNews" | "Story" | "Media" | "Preview" | "Recap" | ... */
  type: string;
  headline: string;
  description: string | null;
  published: string; // ISO timestamp
  url: string | null;
  athletes: { espnId: string; name: string }[];
};

type RawArticle = {
  id?: number | string;
  type?: string;
  headline?: string;
  description?: string;
  published?: string;
  links?: { web?: { href?: string } };
  categories?: {
    type?: string;
    athleteId?: number | string;
    description?: string;
    athlete?: { id?: number | string; description?: string };
  }[];
};

export async function fetchNflNews(limit = 50): Promise<EspnArticle[]> {
  const res = await fetch(`${NEWS_URL}?limit=${limit}`, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`ESPN news fetch failed: ${res.status}`);
  }
  const json = (await res.json()) as { articles?: RawArticle[] };
  return (json.articles ?? []).flatMap((a) => {
    if (a.id == null || !a.headline || !a.published) return [];
    const athletes = (a.categories ?? [])
      .filter((c) => c.type === "athlete")
      .flatMap((c) => {
        const id = c.athleteId ?? c.athlete?.id;
        const name = c.description ?? c.athlete?.description;
        return id != null && name ? [{ espnId: String(id), name }] : [];
      });
    return [
      {
        id: String(a.id),
        type: a.type ?? "Story",
        headline: a.headline,
        description: a.description ?? null,
        published: a.published,
        url: a.links?.web?.href ?? null,
        athletes,
      },
    ];
  });
}

/** Article types worth turning into threads. Video clips / previews are skipped. */
export const SEEDABLE_ARTICLE_TYPES = new Set(["HeadlineNews", "Story"]);
