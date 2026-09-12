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

// ---------------------------------------------------------------------------------------
// Schedule (the same public host): one call per week returns that week's games with
// kickoff, teams and whether the game is over. Team codes are ESPN's; mapEspnTeam() turns
// them into Sleeper's, which everything else here uses.
// ---------------------------------------------------------------------------------------

const SCOREBOARD_URL = "https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard";

export type EspnGame = {
  id: string;
  season: number;
  week: number;
  homeTeam: string;
  awayTeam: string;
  kickoff: Date;
  isOver: boolean;
  homeScore: number | null;
  awayScore: number | null;
};

const TEAM_ALIASES: Record<string, string> = { WSH: "WAS" };

export function mapEspnTeam(abbr: string): string {
  return TEAM_ALIASES[abbr] ?? abbr;
}

type RawScoreboard = {
  events?: {
    id?: string | number;
    date?: string;
    status?: { type?: { completed?: boolean } };
    competitions?: { competitors?: { homeAway?: string; score?: string | number; team?: { abbreviation?: string } }[] }[];
  }[];
};

/** Regular-season week `week` of `season` (seasontype 2 = regular season). */
export async function fetchWeekSchedule(season: number, week: number): Promise<EspnGame[]> {
  const res = await fetch(`${SCOREBOARD_URL}?seasontype=2&week=${week}&dates=${season}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`ESPN scoreboard ${res.status} for ${season} week ${week}`);
  const data = (await res.json()) as RawScoreboard;
  const games: EspnGame[] = [];
  for (const e of data.events ?? []) {
    const comp = e.competitions?.[0]?.competitors ?? [];
    const home = comp.find((c) => c.homeAway === "home");
    const away = comp.find((c) => c.homeAway === "away");
    if (!e.id || !e.date || !home?.team?.abbreviation || !away?.team?.abbreviation) continue;
    const score = (v: string | number | undefined) => (v === undefined || v === "" ? null : Number(v));
    games.push({
      id: String(e.id),
      season,
      week,
      homeTeam: mapEspnTeam(home.team.abbreviation),
      awayTeam: mapEspnTeam(away.team.abbreviation),
      kickoff: new Date(e.date),
      isOver: Boolean(e.status?.type?.completed),
      homeScore: score(home.score),
      awayScore: score(away.score),
    });
  }
  return games;
}
