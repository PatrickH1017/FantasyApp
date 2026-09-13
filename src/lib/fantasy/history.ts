// League history entered by hand — the rules for a season a league played somewhere
// else (ESPN, Sleeper, Yahoo…) and brought here, plus the N/A-aware labels the history
// pages use. Pure; tested.

export type ImportedTeamRow = {
  /** The franchise this row belongs to (a FantasyTeam id). */
  teamId: string;
  /** The team's name that year (names change; the franchise is what persists). */
  name: string;
  wins: number | null;
  losses: number | null;
  ties: number | null;
  pointsFor: number | null;
  pointsAgainst: number | null;
  finalRank: number | null;
  /** null = not known. */
  madePlayoffs: boolean | null;
  isChampion: boolean;
};

export const IMPORT_SOURCES = ["ESPN", "Sleeper", "Yahoo", "NFL.com", "CBS", "Other"] as const;

const MAX_GAMES = 30;
const MAX_POINTS = 5000;

/**
 * Why a hand-entered season can't be saved, or null if it can. Blanks (null) are fine
 * everywhere — that's the point — but what *is* filled in has to make sense: one champion
 * at most, ranks unique, numbers non-negative and within reason.
 */
export function validateImportedSeason(year: number, rows: ImportedTeamRow[], opts: { currentYear: number; leagueTeamIds: string[] }): string | null {
  if (!Number.isInteger(year) || year < 1990 || year > opts.currentYear) return `Year must be between 1990 and ${opts.currentYear}.`;
  if (rows.length < 2) return "A season needs at least two teams.";
  const known = new Set(opts.leagueTeamIds);
  const seen = new Set<string>();
  const ranks = new Set<number>();
  let champions = 0;
  for (const r of rows) {
    if (!known.has(r.teamId)) return "One of the rows isn't a franchise in this league.";
    if (seen.has(r.teamId)) return "A franchise is listed twice.";
    seen.add(r.teamId);
    if (!r.name.trim()) return "Every team needs a name.";
    if (r.name.trim().length > 40) return "Keep team names under 40 characters.";
    for (const [label, n, max] of [
      ["Wins", r.wins, MAX_GAMES],
      ["Losses", r.losses, MAX_GAMES],
      ["Ties", r.ties, MAX_GAMES],
    ] as const) {
      if (n !== null && (!Number.isInteger(n) || n < 0 || n > max)) return `${label} must be a whole number from 0 to ${max}.`;
    }
    for (const [label, n] of [
      ["Points for", r.pointsFor],
      ["Points against", r.pointsAgainst],
    ] as const) {
      if (n !== null && (!Number.isFinite(n) || n < 0 || n > MAX_POINTS)) return `${label} must be between 0 and ${MAX_POINTS}.`;
    }
    if (r.finalRank !== null) {
      if (!Number.isInteger(r.finalRank) || r.finalRank < 1 || r.finalRank > rows.length) return `Final rank must be from 1 to ${rows.length}.`;
      if (ranks.has(r.finalRank)) return `Two teams can't both finish ${ordinal(r.finalRank)}.`;
      ranks.add(r.finalRank);
    }
    if (r.isChampion) {
      champions++;
      if (r.finalRank !== null && r.finalRank !== 1) return "The champion finished 1st.";
      if (r.madePlayoffs === false) return "The champion made the playoffs.";
    }
  }
  if (champions > 1) return "Only one team can be champion.";
  return null;
}

/** Champion ⇒ rank 1 and playoffs, whatever was typed; names trimmed. Applied before saving. */
export function normalizeImportedRows(rows: ImportedTeamRow[]): ImportedTeamRow[] {
  return rows.map((r) => ({
    ...r,
    name: r.name.trim(),
    finalRank: r.isChampion ? 1 : r.finalRank,
    madePlayoffs: r.isChampion ? true : r.madePlayoffs,
  }));
}

/** "10-4", "10-4-1", or "N/A" when the record isn't known. */
export function recordLabel(t: { wins: number | null; losses: number | null; ties: number | null }): string {
  if (t.wins === null || t.losses === null) return "N/A";
  return `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}`;
}

/** "1234.5" or "N/A". */
export function pointsLabel(n: number | null, digits = 1): string {
  return n === null ? "N/A" : n.toFixed(digits);
}

/**
 * The line under a league's name: which season this is, and what's at stake in it. A
 * league's seasons are numbered from its own first one (imported history counts — a
 * franchise that played four years on ESPN and its fifth here is on season five), so
 * "season 1" really is the first champion anyone in this league will ever have.
 */
export function seasonHypeLine(input: { seasonNumber: number; leagueName: string; champions: number }): string {
  const { seasonNumber: n, leagueName, champions } = input;
  if (n <= 1) return `The first season in ${leagueName} history — nobody's name is on the trophy yet.`;
  if (champions === 0) return `Season ${n} of ${leagueName}, and the trophy is still unclaimed.`;
  const names = champions === 1 ? "one name on the trophy" : `${champions} names on the trophy`;
  if (n % 5 === 0) return `${n} seasons of ${leagueName} — ${names} so far.`;
  return `Season ${n} — ${names}, and everyone else has a year of film on them.`;
}

export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/**
 * Sorting an imported table when there's no schedule to compute standings from: by
 * final rank when given, then by record, then points, then name. Unknowns sink.
 */
export function sortImportedTable<T extends { finalRank: number | null; wins: number | null; losses: number | null; pointsFor: number | null; name: string }>(rows: T[]): T[] {
  const pct = (t: T) => (t.wins === null || t.losses === null ? -1 : t.wins + t.losses === 0 ? 0 : t.wins / (t.wins + t.losses));
  return [...rows].sort(
    (a, b) => (a.finalRank ?? 99) - (b.finalRank ?? 99) || pct(b) - pct(a) || (b.pointsFor ?? -1) - (a.pointsFor ?? -1) || a.name.localeCompare(b.name),
  );
}
