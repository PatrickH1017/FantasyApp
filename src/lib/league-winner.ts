// Pure rules for the League Winner award. Client-safe; tested in league-winner.test.ts.

export type EligibilityInputs = {
  preseasonRank: number | null;
  /** Admin override: true/false wins; null applies the rule. */
  leagueWinnerEligible: boolean | null;
};

/**
 * "Drafted late" proxy: the player was outside the preseason top `minRank` by Sleeper's
 * search rank when predictions opened (unranked counts as late). The admin can override
 * individual players in either direction.
 */
export function isLeagueWinnerEligible(p: EligibilityInputs, minRank: number): boolean {
  if (p.leagueWinnerEligible !== null) return p.leagueWinnerEligible;
  return p.preseasonRank === null || p.preseasonRank > minRank;
}

/** The NFL season is named for the year it kicks off; Jan/Feb still belong to the previous one. */
export function seasonYearFor(date: Date = new Date()): number {
  const month = date.getUTCMonth(); // 0 = Jan
  return month < 2 ? date.getUTCFullYear() - 1 : date.getUTCFullYear();
}

export type SeasonPhase = "PREDICTIONS" | "LOCKED" | "BRACKET" | "COMPLETE";

/** Picks are accepted only while the status says so AND the deadline hasn't passed. */
export function predictionsOpen(
  season: { status: SeasonPhase; predictionsCloseAt: Date },
  now: Date = new Date(),
): boolean {
  return season.status === "PREDICTIONS" && season.predictionsCloseAt.getTime() > now.getTime();
}

/** The bracket can start once picks are no longer being accepted (locked, or past the deadline). */
export function canStartBracket(
  season: { status: SeasonPhase; predictionsCloseAt: Date },
  now: Date = new Date(),
): boolean {
  return season.status === "LOCKED" || (season.status === "PREDICTIONS" && !predictionsOpen(season, now));
}

// ---------------------------------------------------------------------------------------
// Bracket (Phase 2)
// ---------------------------------------------------------------------------------------

export const BRACKET_SIZES = [4, 8, 16] as const;
export const DEFAULT_BRACKET_SIZE = 8;
/** One round per fantasy week: an 8-player bracket spans Weeks 15–17, the fantasy playoffs. */
export const DEFAULT_ROUND_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
/** A round never gets less than this, even if the clock is being caught up on. */
const MIN_ROUND_MS = 2 * DAY_MS;

/**
 * The bracket starts itself once picks are no longer accepted and its start date has
 * arrived. (Started early by the admin, `bracketStartsAt` is simply moved to "now".)
 */
export function bracketDue(
  season: { status: SeasonPhase; predictionsCloseAt: Date; bracketStartsAt: Date | null; bracketRound: number },
  now: Date = new Date(),
): boolean {
  return (
    season.bracketRound === 0 &&
    season.bracketStartsAt !== null &&
    season.bracketStartsAt.getTime() <= now.getTime() &&
    canStartBracket(season, now)
  );
}

/**
 * When round `round` closes: anchored to the schedule (start + round × days) so a late
 * cron tick doesn't shift the whole bracket — but never sooner than MIN_ROUND_MS from now,
 * so catching up after an outage can't burn through rounds nobody voted in.
 */
export function bracketRoundCloseAt(startsAt: Date, round: number, roundDays: number, now: Date = new Date()): Date {
  const scheduled = startsAt.getTime() + round * roundDays * DAY_MS;
  return new Date(Math.max(scheduled, now.getTime() + MIN_ROUND_MS));
}

/**
 * How many players make the bracket: the largest power of two that the number of distinct
 * picked players can fill, capped at `max`. Fewer than two picked players = no bracket (0).
 */
export function bracketSizeFor(distinctPicked: number, max: number): number {
  let size = 1;
  while (size * 2 <= Math.min(distinctPicked, max)) size *= 2;
  return size >= 2 ? size : 0;
}

export function roundCount(size: number): number {
  return Math.round(Math.log2(size));
}

/**
 * Seeds in first-round slot order, the standard tournament layout: 1 plays the lowest seed,
 * and the top two can only meet in the final. 8 → [1, 8, 4, 5, 2, 7, 3, 6].
 */
export function bracketSeedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

export type Seedable = { playerId: string; count: number; preseasonRank: number | null; name: string };

/**
 * Seeding order for the bracket: most picks first. Equal picks → the bigger underdog (later
 * preseason rank, unranked counting as latest) — the better League Winner story — then name.
 */
export function rankForSeeding<T extends Seedable>(standings: T[]): T[] {
  return [...standings].sort((a, b) => {
    if (a.count !== b.count) return b.count - a.count;
    const ra = a.preseasonRank ?? Number.POSITIVE_INFINITY;
    const rb = b.preseasonRank ?? Number.POSITIVE_INFINITY;
    if (ra !== rb) return rb - ra;
    return a.name.localeCompare(b.name);
  });
}

export type FirstRoundMatch = {
  slot: number;
  home: { playerId: string; seed: number };
  away: { playerId: string; seed: number };
};

/** Pairs the top `size` seeded players into first-round matches. `seeded` must already be ranked. */
export function buildFirstRound(seeded: { playerId: string }[], size: number): FirstRoundMatch[] {
  const order = bracketSeedOrder(size);
  const matches: FirstRoundMatch[] = [];
  for (let slot = 0; slot < size / 2; slot++) {
    const homeSeed = order[slot * 2];
    const awaySeed = order[slot * 2 + 1];
    matches.push({
      slot,
      home: { playerId: seeded[homeSeed - 1].playerId, seed: homeSeed },
      away: { playerId: seeded[awaySeed - 1].playerId, seed: awaySeed },
    });
  }
  return matches;
}

export type MatchTally = { homeSeed: number; awaySeed: number; homeVotes: number; awayVotes: number };

/**
 * Who advances: more votes. A tie goes to the better seed — the player more people called
 * before the season — until there's a stats source for the "average PPG" tiebreak.
 */
export function decideMatch(m: MatchTally): "home" | "away" {
  if (m.homeVotes !== m.awayVotes) return m.homeVotes > m.awayVotes ? "home" : "away";
  return m.homeSeed <= m.awaySeed ? "home" : "away";
}

/** Whether a round is still taking votes. */
export function bracketRoundOpen(
  season: { status: SeasonPhase; bracketRoundClosesAt: Date | null },
  now: Date = new Date(),
): boolean {
  return (
    season.status === "BRACKET" &&
    season.bracketRoundClosesAt !== null &&
    season.bracketRoundClosesAt.getTime() > now.getTime()
  );
}

/** "Final", "Semifinals", "Quarterfinals", "Round of 16". */
export function roundName(round: number, totalRounds: number): string {
  const remaining = totalRounds - round; // 0 = final
  if (remaining === 0) return "Final";
  if (remaining === 1) return "Semifinals";
  if (remaining === 2) return "Quarterfinals";
  return `Round of ${2 ** (remaining + 1)}`;
}

/** Suggested bracket start: fantasy playoffs begin around Week 15 — the second Tuesday of December. */
export function suggestedBracketStart(year: number): Date {
  const d = new Date(Date.UTC(year, 11, 8, 6, 0, 0)); // Dec 8 is the earliest "second Tuesday"
  const shift = (2 - d.getUTCDay() + 7) % 7;
  d.setUTCDate(d.getUTCDate() + shift);
  return d;
}

export function leagueWinnerBadge(year: number): { badge: string; label: string } {
  return { badge: `league-winner-${year}`, label: `🏆 Called it ${year}` };
}

/**
 * How a past title reads next to a player: the reigning champ is "last year's League Winner"
 * for the whole following season; older titles just carry the year.
 */
export function titleLabel(wonYear: number, currentSeasonYear: number): string {
  if (wonYear === currentSeasonYear) return `${wonYear} League Winner`;
  if (wonYear === currentSeasonYear - 1) return `Last year's League Winner (${wonYear})`;
  return `${wonYear} League Winner`;
}

/** Default deadline suggestion when the admin opens a season: end of NFL Week 4 (roughly). */
export function suggestedCloseDate(year: number): Date {
  // Week 4 wraps up the last Monday night of September / first of October. A Tuesday
  // 06:00 UTC keeps the whole MNF game inside the window for US time zones.
  const d = new Date(Date.UTC(year, 8, 30, 6, 0, 0)); // Sep 30
  const day = d.getUTCDay(); // 0 Sun … 2 Tue
  const shift = (2 - day + 7) % 7;
  d.setUTCDate(d.getUTCDate() + shift);
  return d;
}
