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

/** A game as the live scoreboard shows it: the schedule row plus where the game stands right now. */
export type EspnScoreboardGame = EspnGame & {
  /** ESPN's own: "pre" before kickoff, "in" while playing, "post" when done. */
  state: "pre" | "in" | "post";
  /** ESPN's short status line — "10:32 - 3rd", "Halftime", "Final", "Final/OT", "Sun 1:00 PM". */
  detail: string | null;
};

type RawScoreboard = {
  events?: {
    id?: string | number;
    date?: string;
    status?: { type?: { completed?: boolean; state?: string; shortDetail?: string } };
    competitions?: { competitors?: { homeAway?: string; score?: string | number; team?: { abbreviation?: string } }[] }[];
  }[];
};

/**
 * Regular-season week `week` of `season` (seasontype 2 = regular season) with live state.
 * The same free endpoint the schedule sync uses; it updates during play, so polling it is
 * what makes the rail's scoreboard live (DESIGN_NOTES §11).
 */
export async function fetchWeekScoreboard(season: number, week: number): Promise<EspnScoreboardGame[]> {
  const res = await fetch(`${SCOREBOARD_URL}?seasontype=2&week=${week}&dates=${season}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`ESPN scoreboard ${res.status} for ${season} week ${week}`);
  const data = (await res.json()) as RawScoreboard;
  const games: EspnScoreboardGame[] = [];
  for (const e of data.events ?? []) {
    const comp = e.competitions?.[0]?.competitors ?? [];
    const home = comp.find((c) => c.homeAway === "home");
    const away = comp.find((c) => c.homeAway === "away");
    if (!e.id || !e.date || !home?.team?.abbreviation || !away?.team?.abbreviation) continue;
    const score = (v: string | number | undefined) => (v === undefined || v === "" ? null : Number(v));
    const rawState = e.status?.type?.state;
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
      state: rawState === "in" ? "in" : rawState === "post" || e.status?.type?.completed ? "post" : "pre",
      detail: e.status?.type?.shortDetail ?? null,
    });
  }
  return games;
}

/** The schedule shape the daily sync stores — the scoreboard rows without their live state. */
export async function fetchWeekSchedule(season: number, week: number): Promise<EspnGame[]> {
  return (await fetchWeekScoreboard(season, week)).map((g) => ({
    id: g.id,
    season: g.season,
    week: g.week,
    homeTeam: g.homeTeam,
    awayTeam: g.awayTeam,
    kickoff: g.kickoff,
    isOver: g.isOver,
    homeScore: g.homeScore,
    awayScore: g.awayScore,
  }));
}
