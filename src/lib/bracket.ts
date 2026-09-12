// The League Winner bracket engine: seeding, tallying, advancing, crowning. Used by the
// admin Server Actions (src/lib/actions/league-winner.ts) and by the hourly job, whose
// runBracketClock() starts a bracket when its date arrives and advances rounds whose clock
// has run out. No session checks live here — callers own authorization. The pure rules
// (schedule, seed order, tiebreaks) are in src/lib/league-winner.ts.

import { prisma } from "@/lib/prisma";
import {
  bracketDue,
  bracketRoundCloseAt,
  bracketSizeFor,
  buildFirstRound,
  canStartBracket,
  decideMatch,
  leagueWinnerBadge,
  rankForSeeding,
  roundCount,
} from "@/lib/league-winner";

export type BracketResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

/**
 * The writes that end a season: mark the winner and hand the badge to everyone who picked
 * them. Returned as a list so the caller can commit them in one transaction with its own
 * writes (the final's result, say). Idempotent — re-running only re-asserts the same rows.
 */
export async function crownWrites(year: number, playerId: string) {
  const callers = await prisma.leagueWinnerPick.findMany({
    where: { seasonYear: year, playerId },
    select: { userId: true },
  });
  const { badge, label } = leagueWinnerBadge(year);
  return [
    prisma.season.update({
      where: { year },
      data: { status: "COMPLETE", winnerPlayerId: playerId, bracketRoundClosesAt: null },
    }),
    prisma.userBadge.createMany({
      data: callers.map((c) => ({ userId: c.userId, badge, label })),
      skipDuplicates: true,
    }),
  ];
}

/**
 * Seeds the most-picked players into round 1 and opens voting. The bracket shrinks to
 * whatever the picks can fill (5 distinct players → a 4-player bracket). The season's own
 * schedule (`bracketMaxSize`, `bracketRoundDays`, `bracketStartsAt`) is used unless
 * overridden; `startsAt` becomes the anchor every round's close is computed from.
 */
export async function startBracket(
  year: number,
  opts: { maxSize?: number; roundDays?: number; startsAt?: Date; now?: Date } = {},
): Promise<BracketResult<{ size: number }>> {
  const season = await prisma.season.findUnique({ where: { year } });
  if (!season) return { ok: false, error: "No season yet." };
  const now = opts.now ?? new Date();
  if (!canStartBracket(season, now)) {
    return { ok: false, error: "Picks are still being accepted — lock them (or wait for the deadline) first." };
  }
  const maxSize = opts.maxSize ?? season.bracketMaxSize;
  const roundDays = opts.roundDays ?? season.bracketRoundDays;
  const startsAt = opts.startsAt ?? now;

  const groups = await prisma.leagueWinnerPick.groupBy({
    by: ["playerId"],
    where: { seasonYear: year },
    _count: { _all: true },
  });
  const size = bracketSizeFor(groups.length, maxSize);
  if (size === 0) {
    return {
      ok: false,
      error: "At least two different players need picks before a bracket makes sense — crown the winner directly instead.",
    };
  }

  const players = await prisma.player.findMany({
    where: { id: { in: groups.map((g) => g.playerId) } },
    select: { id: true, name: true, preseasonRank: true },
  });
  const byId = new Map(players.map((p) => [p.id, p]));
  const seeded = rankForSeeding(
    groups.flatMap((g) => {
      const p = byId.get(g.playerId);
      return p ? [{ playerId: p.id, count: g._count._all, preseasonRank: p.preseasonRank, name: p.name }] : [];
    }),
  );
  const first = buildFirstRound(seeded, size);

  await prisma.$transaction([
    prisma.bracketMatch.deleteMany({ where: { seasonYear: year } }),
    prisma.bracketMatch.createMany({
      data: first.map((m) => ({
        seasonYear: year,
        round: 1,
        slot: m.slot,
        homePlayerId: m.home.playerId,
        homeSeed: m.home.seed,
        awayPlayerId: m.away.playerId,
        awaySeed: m.away.seed,
      })),
    }),
    prisma.season.update({
      where: { year },
      data: {
        status: "BRACKET",
        bracketStartsAt: startsAt,
        bracketMaxSize: maxSize,
        bracketSize: size,
        bracketRound: 1,
        bracketRoundDays: roundDays,
        bracketRoundClosesAt: bracketRoundCloseAt(startsAt, 1, roundDays, now),
      },
    }),
  ]);
  return { ok: true, size };
}

/** Throws the bracket away and goes back to LOCKED. Votes cascade with the matches. */
export async function cancelBracket(year: number): Promise<BracketResult> {
  const season = await prisma.season.findUnique({ where: { year } });
  if (!season || season.status !== "BRACKET") return { ok: false, error: "The bracket isn't running." };
  await prisma.$transaction([
    prisma.bracketMatch.deleteMany({ where: { seasonYear: year } }),
    prisma.season.update({
      where: { year },
      // bracketStartsAt is cleared too, otherwise the clock would start it again next tick.
      data: { status: "LOCKED", bracketSize: null, bracketRound: 0, bracketRoundClosesAt: null, bracketStartsAt: null },
    }),
  ]);
  return { ok: true };
}

/**
 * Tallies the current round, records winners, and either opens the next round or — after
 * the final — crowns the League Winner. Safe to race: the next round's rows are unique per
 * (season, round, slot), so a second concurrent call fails instead of double-advancing.
 */
export async function advanceBracketRound(
  year: number,
): Promise<BracketResult<{ outcome: "advanced" | "crowned"; round: number }>> {
  const season = await prisma.season.findUnique({ where: { year } });
  if (!season || season.status !== "BRACKET" || !season.bracketSize) {
    return { ok: false, error: "The bracket isn't running." };
  }
  const round = season.bracketRound;
  const totalRounds = roundCount(season.bracketSize);

  const [matches, tallies] = await Promise.all([
    prisma.bracketMatch.findMany({ where: { seasonYear: year, round }, orderBy: { slot: "asc" } }),
    prisma.bracketVote.groupBy({
      by: ["matchId", "playerId"],
      where: { match: { seasonYear: year, round } },
      _count: { _all: true },
    }),
  ]);
  const votesFor = (matchId: string, playerId: string) =>
    tallies.find((t) => t.matchId === matchId && t.playerId === playerId)?._count._all ?? 0;

  const decided = matches.map((m) => {
    if (!m.homePlayerId || !m.awayPlayerId || m.homeSeed == null || m.awaySeed == null) {
      throw new Error(`Bracket match ${m.id} has an empty side`);
    }
    const side = decideMatch({
      homeSeed: m.homeSeed,
      awaySeed: m.awaySeed,
      homeVotes: votesFor(m.id, m.homePlayerId),
      awayVotes: votesFor(m.id, m.awayPlayerId),
    });
    return {
      id: m.id,
      winnerId: side === "home" ? m.homePlayerId : m.awayPlayerId,
      winnerSeed: side === "home" ? m.homeSeed : m.awaySeed,
    };
  });
  if (decided.length === 0) return { ok: false, error: "This round has no matches." };

  const now = new Date();
  const recordWinners = decided.map((d) =>
    prisma.bracketMatch.update({ where: { id: d.id }, data: { winnerPlayerId: d.winnerId, decidedAt: now } }),
  );

  if (round >= totalRounds) {
    await prisma.$transaction([...recordWinners, ...(await crownWrites(year, decided[0].winnerId))]);
    return { ok: true, outcome: "crowned", round };
  }

  // Winners of slots 2i and 2i+1 meet in slot i; the better seed takes the "home" line.
  const next = [];
  for (let slot = 0; slot < decided.length / 2; slot++) {
    const pair = [decided[slot * 2], decided[slot * 2 + 1]].sort((a, b) => a.winnerSeed - b.winnerSeed);
    next.push({
      seasonYear: year,
      round: round + 1,
      slot,
      homePlayerId: pair[0].winnerId,
      homeSeed: pair[0].winnerSeed,
      awayPlayerId: pair[1].winnerId,
      awaySeed: pair[1].winnerSeed,
    });
  }
  await prisma.$transaction([
    ...recordWinners,
    prisma.bracketMatch.createMany({ data: next }),
    prisma.season.update({
      where: { year },
      data: {
        bracketRound: round + 1,
        bracketRoundClosesAt: bracketRoundCloseAt(
          season.bracketStartsAt ?? now,
          round + 1,
          season.bracketRoundDays,
          now,
        ),
      },
    }),
  ]);
  return { ok: true, outcome: "advanced", round: round + 1 };
}

export type BracketClockResult = { started: number[]; advanced: number[]; crowned: number[] };

/**
 * For the hourly job: start any bracket whose date has come, and advance any round whose
 * clock has run out. Each advance opens a fresh window, so one tick moves a season on by
 * at most one round. Errors are logged per season and never thrown — the job carries on.
 */
export async function runBracketClock(now: Date = new Date()): Promise<BracketClockResult> {
  const result: BracketClockResult = { started: [], advanced: [], crowned: [] };

  const waiting = await prisma.season.findMany({
    where: { status: { in: ["PREDICTIONS", "LOCKED"] }, bracketRound: 0, bracketStartsAt: { lte: now } },
    select: { year: true, status: true, predictionsCloseAt: true, bracketStartsAt: true, bracketRound: true },
  });
  for (const season of waiting) {
    if (!bracketDue(season, now)) continue;
    const started = await startBracket(season.year, { startsAt: season.bracketStartsAt ?? now, now });
    if (!started.ok) {
      console.error(`[bracket] could not start ${season.year}: ${started.error}`);
      continue;
    }
    result.started.push(season.year);
  }

  const due = await prisma.season.findMany({
    where: { status: "BRACKET", bracketRoundClosesAt: { lte: now } },
    select: { year: true },
  });
  for (const { year } of due) {
    const advanced = await advanceBracketRound(year);
    if (!advanced.ok) {
      console.error(`[bracket] could not advance ${year}: ${advanced.error}`);
      continue;
    }
    (advanced.outcome === "crowned" ? result.crowned : result.advanced).push(year);
  }
  return result;
}
