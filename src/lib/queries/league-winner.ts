// Read side for the League Winner award.
import "server-only";

import { prisma } from "@/lib/prisma";
import {
  bracketRoundOpen,
  canStartBracket,
  isLeagueWinnerEligible,
  predictionsOpen,
  rankForSeeding,
  roundCount,
  roundName,
  type SeasonPhase,
} from "@/lib/league-winner";
import { playerSummarySelect, type PlayerSummary } from "@/lib/queries/players";
import { sortRoster } from "@/lib/roster";

export type SeasonView = {
  year: number;
  status: SeasonPhase;
  predictionsCloseAt: Date;
  minRank: number;
  /** Picks are being accepted right now. */
  isOpen: boolean;
  totalPicks: number;
  winner: PlayerSummary | null;
  /** Bracket (Phase 2). `bracketRound` is 0 until it starts. */
  canStartBracket: boolean;
  /** When the hourly job will start the bracket by itself (null = not scheduled). */
  bracketStartsAt: Date | null;
  bracketMaxSize: number;
  bracketRoundDays: number;
  bracketSize: number | null;
  bracketRound: number;
  bracketTotalRounds: number;
  bracketRoundName: string | null;
  bracketRoundClosesAt: Date | null;
  /** The current round is taking votes right now. */
  bracketOpen: boolean;
  /** Last season's League Winner — the reigning champ, labelled as such through this season. */
  previousWinner: PlayerSummary | null;
};

/** The most recent season, or null before the admin has opened one. */
export async function getCurrentSeason(): Promise<SeasonView | null> {
  const season = await prisma.season.findFirst({
    orderBy: { year: "desc" },
    include: {
      winner: { select: playerSummarySelect },
      _count: { select: { picks: true } },
    },
  });
  if (!season) return null;
  const previous = await prisma.season.findUnique({
    where: { year: season.year - 1 },
    select: { winner: { select: playerSummarySelect } },
  });
  const totalRounds = season.bracketSize ? roundCount(season.bracketSize) : 0;
  return {
    previousWinner: previous?.winner ?? null,
    year: season.year,
    status: season.status,
    predictionsCloseAt: season.predictionsCloseAt,
    minRank: season.minRank,
    isOpen: predictionsOpen(season),
    totalPicks: season._count.picks,
    winner: season.winner,
    canStartBracket: canStartBracket(season),
    bracketStartsAt: season.bracketStartsAt,
    bracketMaxSize: season.bracketMaxSize,
    bracketRoundDays: season.bracketRoundDays,
    bracketSize: season.bracketSize,
    bracketRound: season.bracketRound,
    bracketTotalRounds: totalRounds,
    bracketRoundName: season.bracketRound > 0 ? roundName(season.bracketRound, totalRounds) : null,
    bracketRoundClosesAt: season.bracketRoundClosesAt,
    bracketOpen: bracketRoundOpen(season),
  };
}

export type BracketSide = { player: PlayerSummary; seed: number; votes: number };

export type BracketMatchView = {
  id: string;
  round: number;
  slot: number;
  home: BracketSide | null;
  away: BracketSide | null;
  winnerPlayerId: string | null;
  /** The viewer's vote in this match (a player id), if any. */
  viewerVote: string | null;
};

export type BracketRoundView = { round: number; name: string; matches: BracketMatchView[] };

export type BracketView = {
  size: number;
  totalRounds: number;
  currentRound: number;
  rounds: BracketRoundView[];
};

/** Every match in the season's bracket with live tallies, grouped by round. Null before it starts. */
export async function getBracket(year: number, viewerId: string | null): Promise<BracketView | null> {
  const season = await prisma.season.findUnique({
    where: { year },
    select: { bracketSize: true, bracketRound: true },
  });
  if (!season?.bracketSize || season.bracketRound === 0) return null;

  const [matches, tallies, viewerVotes] = await Promise.all([
    prisma.bracketMatch.findMany({
      where: { seasonYear: year },
      orderBy: [{ round: "asc" }, { slot: "asc" }],
      select: {
        id: true,
        round: true,
        slot: true,
        homeSeed: true,
        awaySeed: true,
        winnerPlayerId: true,
        homePlayer: { select: playerSummarySelect },
        awayPlayer: { select: playerSummarySelect },
      },
    }),
    prisma.bracketVote.groupBy({
      by: ["matchId", "playerId"],
      where: { match: { seasonYear: year } },
      _count: { _all: true },
    }),
    viewerId
      ? prisma.bracketVote.findMany({
          where: { userId: viewerId, match: { seasonYear: year } },
          select: { matchId: true, playerId: true },
        })
      : Promise.resolve([]),
  ]);
  const votesFor = (matchId: string, playerId: string) =>
    tallies.find((t) => t.matchId === matchId && t.playerId === playerId)?._count._all ?? 0;
  const viewerVoteFor = new Map(viewerVotes.map((v) => [v.matchId, v.playerId]));

  const totalRounds = roundCount(season.bracketSize);
  const rounds: BracketRoundView[] = [];
  for (let round = 1; round <= totalRounds; round++) {
    rounds.push({
      round,
      name: roundName(round, totalRounds),
      matches: matches
        .filter((m) => m.round === round)
        .map((m) => ({
          id: m.id,
          round: m.round,
          slot: m.slot,
          home:
            m.homePlayer && m.homeSeed != null
              ? { player: m.homePlayer, seed: m.homeSeed, votes: votesFor(m.id, m.homePlayer.id) }
              : null,
          away:
            m.awayPlayer && m.awaySeed != null
              ? { player: m.awayPlayer, seed: m.awaySeed, votes: votesFor(m.id, m.awayPlayer.id) }
              : null,
          winnerPlayerId: m.winnerPlayerId,
          viewerVote: viewerVoteFor.get(m.id) ?? null,
        })),
    });
  }
  return { size: season.bracketSize, totalRounds, currentRound: season.bracketRound, rounds };
}

export type PastSeason = { year: number; winner: PlayerSummary; callerCount: number; totalPicks: number };

/** Completed seasons before `beforeYear`, newest first — the hall of fame. */
export async function listPastSeasons(beforeYear: number): Promise<PastSeason[]> {
  const seasons = await prisma.season.findMany({
    where: { year: { lt: beforeYear }, status: "COMPLETE", winnerPlayerId: { not: null } },
    orderBy: { year: "desc" },
    select: {
      year: true,
      winnerPlayerId: true,
      winner: { select: playerSummarySelect },
      _count: { select: { picks: true } },
    },
  });
  if (seasons.length === 0) return [];
  const callerCounts = await prisma.leagueWinnerPick.groupBy({
    by: ["seasonYear", "playerId"],
    where: { OR: seasons.map((s) => ({ seasonYear: s.year, playerId: s.winnerPlayerId! })) },
    _count: { _all: true },
  });
  return seasons.flatMap((s) =>
    s.winner
      ? [
          {
            year: s.year,
            winner: s.winner,
            totalPicks: s._count.picks,
            callerCount:
              callerCounts.find((c) => c.seasonYear === s.year && c.playerId === s.winnerPlayerId)?._count._all ?? 0,
          },
        ]
      : [],
  );
}

/** How many different players have at least one pick — what sizes the bracket. */
export async function countDistinctPicked(year: number): Promise<number> {
  const groups = await prisma.leagueWinnerPick.groupBy({ by: ["playerId"], where: { seasonYear: year } });
  return groups.length;
}

/** How many people picked this player as League Winner in the given season. */
export async function countPicksForPlayer(year: number, playerId: string): Promise<number> {
  return prisma.leagueWinnerPick.count({ where: { seasonYear: year, playerId } });
}

/** Every season this player was crowned League Winner, newest first. */
export async function listTitles(playerId: string): Promise<number[]> {
  const seasons = await prisma.season.findMany({
    where: { winnerPlayerId: playerId, status: "COMPLETE" },
    orderBy: { year: "desc" },
    select: { year: true },
  });
  return seasons.map((s) => s.year);
}

export type PickStanding = { player: PlayerSummary; count: number; share: number };

/** Most-picked players with each one's share of all picks, in the same order the bracket seeds them. */
export async function getPickStandings(year: number, limit = 10): Promise<PickStanding[]> {
  const groups = await prisma.leagueWinnerPick.groupBy({
    by: ["playerId"],
    where: { seasonYear: year },
    _count: { _all: true },
  });
  if (groups.length === 0) return [];

  const total = groups.reduce((sum, g) => sum + g._count._all, 0);
  const players = await prisma.player.findMany({
    where: { id: { in: groups.map((g) => g.playerId) } },
    select: { ...playerSummarySelect, preseasonRank: true },
  });
  const byId = new Map(players.map((p) => [p.id, p]));

  const ranked = rankForSeeding(
    groups.flatMap((g) => {
      const p = byId.get(g.playerId);
      return p ? [{ playerId: p.id, count: g._count._all, preseasonRank: p.preseasonRank, name: p.name, player: p }] : [];
    }),
  );
  return ranked.slice(0, limit).map(({ player, count }) => ({ player, count, share: count / total }));
}

export async function getUserPick(year: number, userId: string): Promise<PlayerSummary | null> {
  const pick = await prisma.leagueWinnerPick.findUnique({
    where: { seasonYear_userId: { seasonYear: year, userId } },
    select: { player: { select: playerSummarySelect } },
  });
  return pick?.player ?? null;
}

/** Tracked players who pass the eligibility rule, in lineup order. */
export async function listEligiblePlayers(minRank: number): Promise<PlayerSummary[]> {
  const players = await prisma.player.findMany({
    where: { isTracked: true },
    select: { ...playerSummarySelect, preseasonRank: true, leagueWinnerEligible: true },
  });
  return sortRoster(players.filter((p) => isLeagueWinnerEligible(p, minRank)));
}

export type Caller = { id: string; displayName: string };

/** Everyone whose pick matched the crowned winner. */
export async function listCallers(year: number, winnerPlayerId: string): Promise<Caller[]> {
  const picks = await prisma.leagueWinnerPick.findMany({
    where: { seasonYear: year, playerId: winnerPlayerId },
    select: { user: { select: { id: true, displayName: true } } },
    orderBy: { createdAt: "asc" },
  });
  return picks.map((p) => p.user);
}
