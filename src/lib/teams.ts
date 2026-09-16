// The 32 NFL teams as static data. Pure, client-safe, and the single source the Team table
// is seeded from (src/lib/sync/teams.ts) — so a fresh database gets the same rows as the
// live one, and a brand refresh (a colour change, a move) is a one-line edit here plus the
// next sync. Keys are Sleeper's abbreviations, the same codes Player.team and NflGame use.

export type Conference = "AFC" | "NFC";
export type Division = "East" | "North" | "South" | "West";

export type TeamInfo = {
  /** Sleeper abbreviation — the Team row's id and the URL (/teams/KC). */
  id: string;
  city: string;
  nickname: string;
  conference: Conference;
  division: Division;
  /** Primary and secondary brand colours, hex. The team page's header band uses both. */
  color: string;
  altColor: string;
};

const T = (id: string, city: string, nickname: string, conference: Conference, division: Division, color: string, altColor: string): TeamInfo => ({
  id,
  city,
  nickname,
  conference,
  division,
  color,
  altColor,
});

/** Every team, grouped the way the standings read: AFC then NFC, East → North → South → West. */
export const TEAMS: readonly TeamInfo[] = [
  T("BUF", "Buffalo", "Bills", "AFC", "East", "#00338D", "#C60C30"),
  T("MIA", "Miami", "Dolphins", "AFC", "East", "#008E97", "#FC4C02"),
  T("NE", "New England", "Patriots", "AFC", "East", "#002244", "#C60C30"),
  T("NYJ", "New York", "Jets", "AFC", "East", "#125740", "#000000"),
  T("BAL", "Baltimore", "Ravens", "AFC", "North", "#241773", "#9E7C0C"),
  T("CIN", "Cincinnati", "Bengals", "AFC", "North", "#FB4F14", "#000000"),
  T("CLE", "Cleveland", "Browns", "AFC", "North", "#311D00", "#FF3C00"),
  T("PIT", "Pittsburgh", "Steelers", "AFC", "North", "#FFB612", "#101820"),
  T("HOU", "Houston", "Texans", "AFC", "South", "#03202F", "#A71930"),
  T("IND", "Indianapolis", "Colts", "AFC", "South", "#002C5F", "#A2AAAD"),
  T("JAX", "Jacksonville", "Jaguars", "AFC", "South", "#006778", "#D7A22A"),
  T("TEN", "Tennessee", "Titans", "AFC", "South", "#0C2340", "#4B92DB"),
  T("DEN", "Denver", "Broncos", "AFC", "West", "#FB4F14", "#002244"),
  T("KC", "Kansas City", "Chiefs", "AFC", "West", "#E31837", "#FFB81C"),
  T("LV", "Las Vegas", "Raiders", "AFC", "West", "#000000", "#A5ACAF"),
  T("LAC", "Los Angeles", "Chargers", "AFC", "West", "#0080C6", "#FFC20E"),
  T("DAL", "Dallas", "Cowboys", "NFC", "East", "#003594", "#869397"),
  T("NYG", "New York", "Giants", "NFC", "East", "#0B2265", "#A71930"),
  T("PHI", "Philadelphia", "Eagles", "NFC", "East", "#004C54", "#A5ACAF"),
  T("WAS", "Washington", "Commanders", "NFC", "East", "#5A1414", "#FFB612"),
  T("CHI", "Chicago", "Bears", "NFC", "North", "#0B162A", "#C83803"),
  T("DET", "Detroit", "Lions", "NFC", "North", "#0076B6", "#B0B7BC"),
  T("GB", "Green Bay", "Packers", "NFC", "North", "#203731", "#FFB612"),
  T("MIN", "Minnesota", "Vikings", "NFC", "North", "#4F2683", "#FFC62F"),
  T("ATL", "Atlanta", "Falcons", "NFC", "South", "#A71930", "#000000"),
  T("CAR", "Carolina", "Panthers", "NFC", "South", "#0085CA", "#101820"),
  T("NO", "New Orleans", "Saints", "NFC", "South", "#D3BC8D", "#101820"),
  T("TB", "Tampa Bay", "Buccaneers", "NFC", "South", "#D50A0A", "#FF7900"),
  T("ARI", "Arizona", "Cardinals", "NFC", "West", "#97233F", "#FFB612"),
  T("LAR", "Los Angeles", "Rams", "NFC", "West", "#003594", "#FFA300"),
  T("SF", "San Francisco", "49ers", "NFC", "West", "#AA0000", "#B3995D"),
  T("SEA", "Seattle", "Seahawks", "NFC", "West", "#002244", "#69BE28"),
];

export const TEAM_INFO: Readonly<Record<string, TeamInfo>> = Object.fromEntries(TEAMS.map((t) => [t.id, t]));

export function teamFullName(t: Pick<TeamInfo, "city" | "nickname">): string {
  return `${t.city} ${t.nickname}`;
}

/** Sleeper team abbreviations → display names. Derived from TEAMS; kept for the many callers. */
export const TEAM_NAMES: Record<string, string> = Object.fromEntries(TEAMS.map((t) => [t.id, teamFullName(t)]));

export function teamName(abbr: string | null | undefined): string {
  if (!abbr) return "Free agent";
  return TEAM_NAMES[abbr] ?? abbr;
}

/** Sleeper's team logo — the same file the team defense "players" already use as a photo. */
export function teamLogoUrl(abbr: string): string {
  return `https://sleepercdn.com/images/team_logos/nfl/${abbr.toLowerCase()}.png`;
}

export const CONFERENCES: readonly Conference[] = ["AFC", "NFC"];
export const DIVISIONS: readonly Division[] = ["East", "North", "South", "West"];

/**
 * Black or white, whichever reads on the given background — for text on a team's brand
 * colour (Pittsburgh's gold and New Orleans' old gold want dark text; most want white).
 * Relative luminance per WCAG, threshold picked so the two golds flip and navy doesn't.
 */
export function readableTextOn(hex: string): "#111111" | "#ffffff" {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  const n = parseInt(m[1], 16);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
  return l > 0.4 ? "#111111" : "#ffffff";
}

// ---------------------------------------------------------------------------------------
// Records and schedules, computed from the NflGame rows the schedule job keeps. Pure so
// the arithmetic is testable without a database (teams.test.ts).
// ---------------------------------------------------------------------------------------

export type ScheduleGame = {
  week: number;
  homeTeam: string;
  awayTeam: string;
  kickoff: Date;
  isOver: boolean;
  homeScore: number | null;
  awayScore: number | null;
};

export type TeamRecord = { wins: number; losses: number; ties: number };

/** "9-7" or "9-7-1" — ties are only spelled out when there is one, the way standings read. */
export function formatRecord(r: TeamRecord): string {
  return r.ties > 0 ? `${r.wins}-${r.losses}-${r.ties}` : `${r.wins}-${r.losses}`;
}

/** Wins, losses and ties over the finished games with a score. Unscored finals are skipped. */
export function computeRecord(games: readonly ScheduleGame[], teamId: string): TeamRecord {
  const r: TeamRecord = { wins: 0, losses: 0, ties: 0 };
  for (const g of games) {
    if (!g.isOver || g.homeScore == null || g.awayScore == null) continue;
    const home = g.homeTeam === teamId;
    if (!home && g.awayTeam !== teamId) continue;
    const us = home ? g.homeScore : g.awayScore;
    const them = home ? g.awayScore : g.homeScore;
    if (us > them) r.wins++;
    else if (us < them) r.losses++;
    else r.ties++;
  }
  return r;
}

export type TeamScheduleRow = {
  week: number;
  /** Null on a bye week. */
  opponent: string | null;
  home: boolean;
  kickoff: Date | null;
  /** "W" | "L" | "T" once the game is over with a score; null before then. */
  result: "W" | "L" | "T" | null;
  /** "27-20", our score first, once known. */
  score: string | null;
};

/** One row per week (byes included), from a season's games, for the team page's schedule. */
export function buildTeamSchedule(games: readonly ScheduleGame[], teamId: string, weeks = 18): TeamScheduleRow[] {
  const byWeek = new Map<number, ScheduleGame>();
  for (const g of games) if (g.homeTeam === teamId || g.awayTeam === teamId) byWeek.set(g.week, g);
  const rows: TeamScheduleRow[] = [];
  for (let week = 1; week <= weeks; week++) {
    const g = byWeek.get(week);
    if (!g) {
      rows.push({ week, opponent: null, home: false, kickoff: null, result: null, score: null });
      continue;
    }
    const home = g.homeTeam === teamId;
    const us = home ? g.homeScore : g.awayScore;
    const them = home ? g.awayScore : g.homeScore;
    const scored = g.isOver && us != null && them != null;
    rows.push({
      week,
      opponent: home ? g.awayTeam : g.homeTeam,
      home,
      kickoff: g.kickoff,
      result: scored ? (us > them ? "W" : us < them ? "L" : "T") : null,
      score: scored ? `${us}-${them}` : null,
    });
  }
  return rows;
}

/** The team's next unplayed game, if the season has one left. */
export function nextGame(games: readonly ScheduleGame[], teamId: string, now: Date = new Date()): ScheduleGame | null {
  return (
    games
      .filter((g) => (g.homeTeam === teamId || g.awayTeam === teamId) && !g.isOver && g.kickoff.getTime() >= now.getTime() - 4 * 60 * 60 * 1000)
      .sort((a, b) => a.kickoff.getTime() - b.kickoff.getTime())[0] ?? null
  );
}

// ---------------------------------------------------------------------------------------
// Standings and playoff seeding, from records. The ordering is the simple one — winning
// percentage, then wins, then name — not the NFL's full tiebreaker procedure (head-to-head,
// division record, common games…); it is right whenever records differ and merely
// approximate when they tie. Good enough for "where do my teams stand", flagged so nobody
// mistakes it for the official table. Pure; tested.
// ---------------------------------------------------------------------------------------

/** Wins plus half a win per tie, over games played. 0 before the season starts. */
export function winPct(r: TeamRecord): number {
  const games = r.wins + r.losses + r.ties;
  return games === 0 ? 0 : (r.wins + r.ties / 2) / games;
}

/** Better record first; ties broken by wins, then alphabetically so the order is stable. */
export function compareStanding(a: { name: string; record: TeamRecord }, b: { name: string; record: TeamRecord }): number {
  return winPct(b.record) - winPct(a.record) || b.record.wins - a.record.wins || a.name.localeCompare(b.name);
}

export type Seeding = {
  /** 1–7 for the conference's playoff field (four division winners, then three wild cards); null outside it. */
  seed: number | null;
  /** 1–16, the team's place in the conference table. */
  rank: number;
  /** 1–4 within the division. */
  divisionPlace: number;
};

/**
 * Every team's playoff seed and conference rank, the way the NFL builds the field: the
 * four division winners take seeds 1–4 in record order, the best three of the rest are
 * the wild cards at 5–7, and everyone else is ranked below them.
 */
export function conferenceSeeding<T extends { id: string; name: string; conference: string; division: string; record: TeamRecord }>(
  teams: readonly T[],
): Map<string, Seeding> {
  const out = new Map<string, Seeding>();
  for (const conference of new Set(teams.map((t) => t.conference))) {
    const members = teams.filter((t) => t.conference === conference);
    const winners = new Set<string>();
    for (const division of new Set(members.map((t) => t.division))) {
      const group = members.filter((t) => t.division === division).sort(compareStanding);
      group.forEach((t, i) => out.set(t.id, { seed: null, rank: 0, divisionPlace: i + 1 }));
      if (group[0]) winners.add(group[0].id);
    }
    const ordered = [...members.filter((t) => winners.has(t.id)).sort(compareStanding), ...members.filter((t) => !winners.has(t.id)).sort(compareStanding)];
    ordered.forEach((t, i) => {
      const s = out.get(t.id)!;
      s.rank = i + 1;
      s.seed = i < 7 ? i + 1 : null;
    });
  }
  return out;
}

/** "1st", "2nd", "3rd", "11th". */
export function ordinal(n: number): string {
  const mod100 = n % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : n % 10 === 1 ? "st" : n % 10 === 2 ? "nd" : n % 10 === 3 ? "rd" : "th";
  return `${n}${suffix}`;
}

/** How long after kickoff a game is treated as possibly still on. */
export const GAME_WINDOW_MS = 5 * 60 * 60 * 1000;

/**
 * The NFL week that is "now": the first week whose last game hasn't been over for a while
 * (its kickoff plus the game window), or the last week on file once the season is done.
 * Null with no games at all. What the scoreboard shows by default.
 */
export function currentNflWeek(games: readonly { week: number; kickoff: Date }[], now: Date = new Date()): number | null {
  const ends = new Map<number, number>();
  for (const g of games) ends.set(g.week, Math.max(ends.get(g.week) ?? 0, g.kickoff.getTime() + GAME_WINDOW_MS));
  const weeks = [...ends.keys()].sort((a, b) => a - b);
  if (weeks.length === 0) return null;
  return weeks.find((w) => ends.get(w)! >= now.getTime()) ?? weeks[weeks.length - 1];
}

export const POSITIONS = ["QB", "RB", "WR", "TE"] as const;
export type Position = (typeof POSITIONS)[number];
