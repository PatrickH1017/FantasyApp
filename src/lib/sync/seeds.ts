// Pure builders for auto-seeded threads. No I/O here — everything is a function of the
// data passed in, which keeps the seeding rules unit-testable (see seeds.test.ts) and
// makes adding a new seed type a matter of adding one builder + one call site.
//
// Every seed carries a `seedKey`, unique per real-world event, so re-running any job is
// idempotent: Thread.seedKey is a unique column and inserts use skipDuplicates.

import type { EspnArticle } from "@/lib/espn";
import { teamName } from "@/lib/teams";
import { utcDateKey } from "@/lib/format";

export type SeedThread = {
  /** The player it's about (the primary tag). Null for a seed about a team alone. */
  playerId: string | null;
  /** The teams it's about, primary first (DESIGN_NOTES §14) — a team change names both. */
  teamIds?: string[];
  seedKey: string;
  title: string;
  body: string;
  sourceUrl?: string | null;
  /** Defaults to now. News seeds use the article's publish time so "Recent" reads correctly. */
  createdAt?: Date;
};

/** The slice of a Player row the builders care about. Both DB rows and Sleeper data map to it. */
export type PlayerSnapshot = {
  id: string;
  name: string;
  team: string | null;
  position: string;
  injuryStatus: string | null;
  injuryBodyPart: string | null;
  injuryNotes: string | null;
  newsUpdatedAt: Date | null;
  depthChartOrder: number | null;
};

/** Injury lines older than this are history, not news — don't post them on first sync. */
export const INJURY_NEWS_MAX_AGE_MS = 21 * 24 * 60 * 60 * 1000;

const STATUS_PHRASE: Record<string, string> = {
  Questionable: "listed as Questionable",
  Doubtful: "listed as Doubtful",
  Out: "ruled Out",
  IR: "placed on Injured Reserve",
  PUP: "placed on the PUP list",
  Sus: "suspended",
  NA: "listed as inactive/NA",
  DNR: "listed as DNR",
};

function statusPhrase(status: string): string {
  return STATUS_PHRASE[status] ?? `listed as ${status}`;
}

function who(p: PlayerSnapshot): string {
  return `${p.name} (${p.position}, ${p.team ?? "FA"})`;
}

// ---------------------------------------------------------------------------------------
// Injury / status changes (daily player sync)
// ---------------------------------------------------------------------------------------

export function buildInjurySeeds(
  prev: PlayerSnapshot | null,
  next: PlayerSnapshot,
  now: Date = new Date(),
): SeedThread[] {
  const seeds: SeedThread[] = [];

  const statusChanged =
    prev?.injuryStatus !== next.injuryStatus || prev?.injuryBodyPart !== next.injuryBodyPart;

  if (next.injuryStatus && statusChanged) {
    const age = next.newsUpdatedAt ? now.getTime() - next.newsUpdatedAt.getTime() : 0;
    if (age <= INJURY_NEWS_MAX_AGE_MS) {
      const part = next.injuryBodyPart ? ` (${next.injuryBodyPart})` : "";
      const notes = next.injuryNotes ? `\n\nSleeper note: ${next.injuryNotes.trim()}` : "";
      seeds.push({
        playerId: next.id,
        seedKey: `injury:${next.id}:${next.injuryStatus}:${next.newsUpdatedAt?.getTime() ?? "na"}`,
        title: `Injury report: ${next.name} ${statusPhrase(next.injuryStatus)}${part}`,
        body:
          `Sleeper now lists ${who(next)} as ${next.injuryStatus}${part}.${notes}\n\n` +
          `What does this do to your lineup? Start, sit, stash, or drop?`,
      });
    }
  }

  if (prev?.injuryStatus && !next.injuryStatus) {
    seeds.push({
      playerId: next.id,
      seedKey: `injury-cleared:${next.id}:${utcDateKey(now)}`,
      title: `${next.name} is off the injury report`,
      body:
        `${who(next)} was ${statusPhrase(prev.injuryStatus)} and is no longer carrying an injury designation on Sleeper.\n\n` +
        `Back in lineups this week, or wait a game?`,
    });
  }

  return seeds;
}

// ---------------------------------------------------------------------------------------
// Team changes (daily player sync)
// ---------------------------------------------------------------------------------------

export function buildTeamChangeSeed(
  prev: PlayerSnapshot | null,
  next: PlayerSnapshot,
  now: Date = new Date(),
): SeedThread | null {
  if (!prev || prev.team === next.team) return null;

  const key = `team:${next.id}:${next.team ?? "FA"}:${utcDateKey(now)}`;
  // Tagged with every club involved, so the move shows on the page he left as well as the
  // one he joined (his Player.team only ever points at the new one).
  const teamIds = [next.team, prev.team].filter((t): t is string => Boolean(t));
  if (next.team && prev.team) {
    return {
      playerId: next.id,
      teamIds,
      seedKey: key,
      title: `${next.name} is now with the ${teamName(next.team)}`,
      body:
        `${next.name} moved from ${teamName(prev.team)} to ${teamName(next.team)} per Sleeper.\n\n` +
        `New offense, new role — does his value go up or down?`,
    };
  }
  if (next.team) {
    return {
      playerId: next.id,
      teamIds,
      seedKey: key,
      title: `${next.name} signs with the ${teamName(next.team)}`,
      body: `${next.name} (${next.position}) is now on the ${teamName(next.team)} roster per Sleeper.\n\nWorth a roster spot?`,
    };
  }
  return {
    playerId: next.id,
    teamIds,
    seedKey: key,
    title: `${next.name} released by the ${teamName(prev.team)}`,
    body: `${next.name} (${next.position}) is no longer listed on a team per Sleeper.\n\nHold or drop?`,
  };
}

// ---------------------------------------------------------------------------------------
// A team's standing thread for one season (DESIGN_NOTES §14) — seeded by the team sync,
// one per team per year, so every team page has somewhere to talk from day one and the
// page can offer a season timeline (2026, 2027, …) as the years accumulate.
// ---------------------------------------------------------------------------------------

export function buildTeamSeasonSeed(team: { id: string; name: string }, year: number): SeedThread {
  return {
    playerId: null,
    teamIds: [team.id],
    seedKey: `team-season:${team.id}:${year}`,
    title: `${team.name} — ${year} season thread`,
    body:
      `The ${team.name} in ${year}: the offense, the depth chart, who's getting the targets, who's losing them, and everything else that ` +
      `decides your lineups. Injury reports and team news post as their own threads on this page — this one is for the season-long conversation.\n\n` +
      `Got a specific question? Start a new thread so it can get voted to the top.`,
  };
}

// ---------------------------------------------------------------------------------------
// Intro thread for a newly tracked player with an empty page (cold start)
// ---------------------------------------------------------------------------------------

export function buildIntroSeed(p: PlayerSnapshot): SeedThread {
  const depth =
    p.depthChartOrder != null
      ? ` Sleeper has him at #${p.depthChartOrder} on the ${p.position} depth chart.`
      : "";
  return {
    playerId: p.id,
    seedKey: `intro:${p.id}`,
    title: `${p.name} — season discussion`,
    body:
      `Catch-all thread for ${who(p)}: start/sit calls, trade value, injury chatter, and hot takes.${depth}\n\n` +
      `Got something specific? Start a new thread so it can get voted to the top.`,
  };
}

// ---------------------------------------------------------------------------------------
// Sleeper "most added" (hourly trending sync; at most one thread per player per UTC day)
// ---------------------------------------------------------------------------------------

export function buildTrendingSeed(
  p: PlayerSnapshot,
  rank: number,
  adds: number,
  now: Date = new Date(),
): SeedThread {
  return {
    playerId: p.id,
    seedKey: `trending-add:${p.id}:${utcDateKey(now)}`,
    title: `${p.name} is the #${rank} most-added player on Sleeper right now`,
    body:
      `${who(p)} was added in ${adds.toLocaleString("en-US")} Sleeper leagues over the last 24 hours.\n\n` +
      `Waiver priority worth it? Who are you dropping for him?`,
  };
}

// ---------------------------------------------------------------------------------------
// ESPN headlines (hourly news sync)
// ---------------------------------------------------------------------------------------

export function buildNewsSeed(article: EspnArticle, playerId: string): SeedThread {
  const summary = article.description?.trim();
  return {
    playerId,
    seedKey: `espn:${article.id}:${playerId}`,
    title: article.headline.trim(),
    body:
      (summary ? `${summary}\n\n` : "") +
      (article.url ? `Source: ESPN — ${article.url}` : "Source: ESPN"),
    sourceUrl: article.url,
    createdAt: new Date(article.published),
  };
}
