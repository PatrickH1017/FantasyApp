// Read side for fantasy league hosting (Decision §9). Shapes are built for the pages a
// league needs: the league home, a season, a team-season, and the franchise history.
import "server-only";

import { prisma } from "@/lib/prisma";
import { headToHead, notableMatchups, type ScoredMatchup } from "@/lib/fantasy/standings";
import { rulesFromRows, type ScoringRules } from "@/lib/fantasy/scoring";
import { toScored } from "@/lib/fantasy/service";
import { playerSummarySelect, type PlayerSummary } from "@/lib/queries/players";

export type LeagueSummary = {
  id: string;
  name: string;
  inviteCode: string;
  teamCount: number;
  seasons: { id: string; year: number; status: string }[];
  createdAt: Date;
};

export async function listLeagues(): Promise<LeagueSummary[]> {
  const leagues = await prisma.fantasyLeague.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      inviteCode: true,
      createdAt: true,
      _count: { select: { teams: true } },
      seasons: { select: { id: true, year: true, status: true }, orderBy: { year: "desc" } },
    },
  });
  return leagues.map((l) => ({ id: l.id, name: l.name, inviteCode: l.inviteCode, teamCount: l._count.teams, seasons: l.seasons, createdAt: l.createdAt }));
}

export type LeagueView = {
  id: string;
  name: string;
  inviteCode: string;
  commissioner: { id: string; displayName: string };
  slots: { qbSlots: number; rbSlots: number; wrSlots: number; teSlots: number; flexSlots: number; benchSlots: number; irSlots: number };
  regularSeasonWeeks: number;
  playoffTeams: number;
  playoffWeeks: number;
  rules: ScoringRules;
  teams: { id: string; name: string; owner: { id: string; displayName: string } | null }[];
  seasons: { id: string; year: number; status: string }[];
};

export async function getLeague(leagueId: string): Promise<LeagueView | null> {
  const l = await prisma.fantasyLeague.findUnique({
    where: { id: leagueId },
    include: {
      commissioner: { select: { id: true, displayName: true } },
      scoringRules: true,
      teams: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, owner: { select: { id: true, displayName: true } } } },
      seasons: { orderBy: { year: "desc" }, select: { id: true, year: true, status: true } },
    },
  });
  if (!l) return null;
  return {
    id: l.id,
    name: l.name,
    inviteCode: l.inviteCode,
    commissioner: l.commissioner,
    slots: { qbSlots: l.qbSlots, rbSlots: l.rbSlots, wrSlots: l.wrSlots, teSlots: l.teSlots, flexSlots: l.flexSlots, benchSlots: l.benchSlots, irSlots: l.irSlots },
    regularSeasonWeeks: l.regularSeasonWeeks,
    playoffTeams: l.playoffTeams,
    playoffWeeks: l.playoffWeeks,
    rules: rulesFromRows(l.scoringRules),
    teams: l.teams,
    seasons: l.seasons,
  };
}

export type TeamSeasonView = {
  id: string;
  teamId: string;
  name: string;
  owner: { id: string; displayName: string } | null;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  pointsAgainst: number;
  draftPosition: number | null;
  finalRank: number | null;
  madePlayoffs: boolean;
  isChampion: boolean;
};

export type MatchupView = {
  id: string;
  week: number;
  homeId: string;
  awayId: string;
  homeScore: number | null;
  awayScore: number | null;
  isPlayoff: boolean;
  playoffRound: number | null;
};

export type DraftPickView = { round: number; pickNumber: number; teamSeasonId: string; player: PlayerSummary };

export type SeasonView = {
  id: string;
  year: number;
  status: string;
  league: { id: string; name: string; regularSeasonWeeks: number; playoffTeams: number };
  teams: TeamSeasonView[];
  matchups: MatchupView[];
  draft: { status: string; picks: DraftPickView[]; totalPicks: number } | null;
};

const teamSeasonSelect = {
  id: true,
  teamId: true,
  name: true,
  wins: true,
  losses: true,
  ties: true,
  pointsFor: true,
  pointsAgainst: true,
  draftPosition: true,
  finalRank: true,
  madePlayoffs: true,
  isChampion: true,
  team: { select: { owner: { select: { id: true, displayName: true } } } },
} as const;

export async function getSeason(leagueId: string, year: number): Promise<SeasonView | null> {
  const s = await prisma.fantasyLeagueSeason.findUnique({
    where: { leagueId_year: { leagueId, year } },
    select: {
      id: true,
      year: true,
      status: true,
      league: {
        select: { id: true, name: true, regularSeasonWeeks: true, playoffTeams: true, qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true, benchSlots: true },
      },
      teamSeasons: { select: teamSeasonSelect, orderBy: [{ draftPosition: "asc" }, { name: "asc" }] },
      matchups: { orderBy: [{ week: "asc" }, { playoffRound: "asc" }], select: { id: true, week: true, homeTeamSeasonId: true, awayTeamSeasonId: true, homeScore: true, awayScore: true, isPlayoff: true, playoffRound: true } },
      draft: {
        select: {
          status: true,
          picks: { orderBy: { pickNumber: "asc" }, select: { round: true, pickNumber: true, teamSeasonId: true, player: { select: playerSummarySelect } } },
        },
      },
    },
  });
  if (!s) return null;
  const rounds = s.league.qbSlots + s.league.rbSlots + s.league.wrSlots + s.league.teSlots + s.league.flexSlots + s.league.benchSlots;
  return {
    id: s.id,
    year: s.year,
    status: s.status,
    league: { id: s.league.id, name: s.league.name, regularSeasonWeeks: s.league.regularSeasonWeeks, playoffTeams: s.league.playoffTeams },
    teams: s.teamSeasons.map(({ team, ...t }) => ({ ...t, owner: team.owner })),
    matchups: s.matchups.map((m) => ({ id: m.id, week: m.week, homeId: m.homeTeamSeasonId, awayId: m.awayTeamSeasonId, homeScore: m.homeScore, awayScore: m.awayScore, isPlayoff: m.isPlayoff, playoffRound: m.playoffRound })),
    draft: s.draft ? { status: s.draft.status, picks: s.draft.picks, totalPicks: rounds * s.teamSeasons.length } : null,
  };
}

export type TeamRoster = { teamSeason: TeamSeasonView; roster: { player: PlayerSummary; acquiredVia: string; pick: { round: number; pickNumber: number } | null }[] };

export async function getTeamRoster(teamSeasonId: string): Promise<TeamRoster | null> {
  const t = await prisma.fantasyTeamSeason.findUnique({
    where: { id: teamSeasonId },
    select: {
      ...teamSeasonSelect,
      roster: { select: { acquiredVia: true, player: { select: playerSummarySelect } } },
      draftPicks: { select: { playerId: true, round: true, pickNumber: true } },
    },
  });
  if (!t) return null;
  const { team, roster, draftPicks, ...rest } = t;
  const pickFor = new Map(draftPicks.map((p) => [p.playerId, { round: p.round, pickNumber: p.pickNumber }]));
  return {
    teamSeason: { ...rest, owner: team.owner },
    roster: roster
      .map((r) => ({ player: r.player, acquiredVia: r.acquiredVia, pick: pickFor.get(r.player.id) ?? null }))
      .sort((a, b) => (a.pick?.pickNumber ?? 999) - (b.pick?.pickNumber ?? 999)),
  };
}

export type FranchiseHistory = {
  teamId: string;
  name: string;
  owner: { id: string; displayName: string } | null;
  seasons: number;
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  playoffs: number;
  titles: number;
  bestSeason: { year: number; pointsFor: number } | null;
};

export type LeagueHistory = {
  franchises: FranchiseHistory[];
  /** franchises[i] vs franchises[j] all-time record, keyed "teamIdA|teamIdB". */
  headToHead: Record<string, { wins: number; losses: number; ties: number }>;
  champions: { year: number; name: string; teamId: string }[];
  pointsRecord: { year: number; name: string; teamId: string; pointsFor: number } | null;
  notable: ReturnType<typeof notableMatchups>;
  /** teamSeasonId → { teamId, name, year } for labelling notable games. */
  teamSeasonNames: Record<string, { teamId: string; name: string; year: number }>;
};

/** Everything the "history" page derives across every season of a league. */
export async function getLeagueHistory(leagueId: string): Promise<LeagueHistory> {
  const [teams, seasons] = await Promise.all([
    prisma.fantasyTeam.findMany({ where: { leagueId }, orderBy: { createdAt: "asc" }, select: { id: true, name: true, owner: { select: { id: true, displayName: true } } } }),
    prisma.fantasyLeagueSeason.findMany({
      where: { leagueId, status: { in: ["IN_SEASON", "PLAYOFFS", "COMPLETE"] } },
      orderBy: { year: "asc" },
      select: {
        year: true,
        status: true,
        teamSeasons: { select: { id: true, teamId: true, name: true, wins: true, losses: true, ties: true, pointsFor: true, madePlayoffs: true, isChampion: true } },
        matchups: { select: { week: true, homeTeamSeasonId: true, awayTeamSeasonId: true, homeScore: true, awayScore: true, isPlayoff: true } },
      },
    }),
  ]);

  const teamOf = new Map<string, string>(); // teamSeasonId → teamId
  const teamSeasonNames: LeagueHistory["teamSeasonNames"] = {};
  const franchises = new Map<string, FranchiseHistory>(
    teams.map((t) => [t.id, { teamId: t.id, name: t.name, owner: t.owner, seasons: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0, playoffs: 0, titles: 0, bestSeason: null }]),
  );
  const champions: LeagueHistory["champions"] = [];
  let pointsRecord: LeagueHistory["pointsRecord"] = null;
  const allGames: ScoredMatchup[] = [];

  for (const s of seasons) {
    for (const ts of s.teamSeasons) {
      teamOf.set(ts.id, ts.teamId);
      teamSeasonNames[ts.id] = { teamId: ts.teamId, name: ts.name, year: s.year };
      const f = franchises.get(ts.teamId);
      if (!f) continue;
      f.seasons++;
      f.wins += ts.wins;
      f.losses += ts.losses;
      f.ties += ts.ties;
      f.pointsFor += ts.pointsFor;
      if (ts.madePlayoffs) f.playoffs++;
      if (ts.isChampion) {
        f.titles++;
        champions.push({ year: s.year, name: ts.name, teamId: ts.teamId });
      }
      if (!f.bestSeason || ts.pointsFor > f.bestSeason.pointsFor) f.bestSeason = { year: s.year, pointsFor: ts.pointsFor };
      if (s.status === "COMPLETE" && (!pointsRecord || ts.pointsFor > pointsRecord.pointsFor)) {
        pointsRecord = { year: s.year, name: ts.name, teamId: ts.teamId, pointsFor: ts.pointsFor };
      }
    }
    // Re-key matchups by franchise so head-to-head spans seasons.
    for (const m of s.matchups) {
      allGames.push({ ...toScored({ ...m, homeTeamSeasonId: teamOf.get(m.homeTeamSeasonId)!, awayTeamSeasonId: teamOf.get(m.awayTeamSeasonId)! }) });
    }
  }

  const headToHeadMap: LeagueHistory["headToHead"] = {};
  const ids = teams.map((t) => t.id);
  for (const a of ids) {
    for (const b of ids) {
      if (a === b) continue;
      const r = headToHead(allGames, a, b);
      headToHeadMap[`${a}|${b}`] = { wins: r.wins, losses: r.losses, ties: r.ties };
    }
  }

  // Notable games are labelled per team-season, so compute them on the original ids.
  const seasonGames: ScoredMatchup[] = seasons.flatMap((s) => s.matchups.filter((m) => m.homeTeamSeasonId !== m.awayTeamSeasonId).map(toScored));

  return {
    franchises: [...franchises.values()].sort((a, b) => b.titles - a.titles || b.wins - a.wins || b.pointsFor - a.pointsFor),
    headToHead: headToHeadMap,
    champions: champions.reverse(),
    pointsRecord,
    notable: notableMatchups(seasonGames, 3),
    teamSeasonNames,
  };
}
