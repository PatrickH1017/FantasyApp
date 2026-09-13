// Read side for fantasy league hosting (Decision §9). Shapes are built for the pages a
// league needs: the league home, a season, a team-season, and the franchise history.
import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { rosterSize, snakeOrder, type DraftSlot } from "@/lib/fantasy/draft";
import type { ImportedTeamRow } from "@/lib/fantasy/history";
import { lineupTotals, sortLineup, type LineupSlot, type LineupSlots } from "@/lib/fantasy/lineup";
import { headToHead, notableMatchups, type ScoredMatchup } from "@/lib/fantasy/standings";
import { rulesFromRows, type ScoringRules } from "@/lib/fantasy/scoring";
import { openSpots, scoringLabel } from "@/lib/fantasy/membership";
import { loadLineup, PICK_CLOCK, toScored } from "@/lib/fantasy/service";
import { playerSummarySelect, type PlayerSummary } from "@/lib/queries/players";

export type LeagueSummary = {
  id: string;
  name: string;
  inviteCode: string;
  isPublic: boolean;
  openJoin: boolean;
  maxTeams: number;
  teamCount: number;
  seasons: { id: string; year: number; status: string; imported: boolean }[];
  createdAt: Date;
};

export async function listLeagues(): Promise<LeagueSummary[]> {
  const leagues = await prisma.fantasyLeague.findMany({
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      inviteCode: true,
      isPublic: true,
      openJoin: true,
      maxTeams: true,
      createdAt: true,
      _count: { select: { teams: true } },
      seasons: { select: { id: true, year: true, status: true, imported: true }, orderBy: { year: "desc" } },
    },
  });
  return leagues.map((l) => ({ id: l.id, name: l.name, inviteCode: l.inviteCode, isPublic: l.isPublic, openJoin: l.openJoin, maxTeams: l.maxTeams, teamCount: l._count.teams, seasons: l.seasons, createdAt: l.createdAt }));
}

export type LeagueView = {
  id: string;
  name: string;
  inviteCode: string;
  isPublic: boolean;
  openJoin: boolean;
  maxTeams: number;
  commissioner: { id: string; displayName: string };
  slots: { qbSlots: number; rbSlots: number; wrSlots: number; teSlots: number; flexSlots: number; kSlots: number; defSlots: number; benchSlots: number; irSlots: number };
  regularSeasonWeeks: number;
  playoffTeams: number;
  playoffWeeks: number;
  rules: ScoringRules;
  teams: { id: string; name: string; logo: string | null; logoColor: string | null; owner: { id: string; displayName: string } | null }[];
  seasons: { id: string; year: number; status: string; imported: boolean; importedFrom: string | null }[];
};

export async function getLeague(leagueId: string): Promise<LeagueView | null> {
  const l = await prisma.fantasyLeague.findUnique({
    where: { id: leagueId },
    include: {
      commissioner: { select: { id: true, displayName: true } },
      scoringRules: true,
      teams: { orderBy: { createdAt: "asc" }, select: { id: true, name: true, logo: true, logoColor: true, owner: { select: { id: true, displayName: true } } } },
      seasons: { orderBy: { year: "desc" }, select: { id: true, year: true, status: true, imported: true, importedFrom: true } },
    },
  });
  if (!l) return null;
  return {
    id: l.id,
    name: l.name,
    inviteCode: l.inviteCode,
    isPublic: l.isPublic,
    openJoin: l.openJoin,
    maxTeams: l.maxTeams,
    commissioner: l.commissioner,
    slots: { qbSlots: l.qbSlots, rbSlots: l.rbSlots, wrSlots: l.wrSlots, teSlots: l.teSlots, flexSlots: l.flexSlots, kSlots: l.kSlots, defSlots: l.defSlots, benchSlots: l.benchSlots, irSlots: l.irSlots },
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
  /** Null only in imported seasons: N/A. */
  wins: number | null;
  losses: number | null;
  ties: number | null;
  pointsFor: number | null;
  pointsAgainst: number | null;
  draftPosition: number | null;
  finalRank: number | null;
  madePlayoffs: boolean | null;
  isChampion: boolean;
  autoPilot: boolean;
  /** The franchise's badge (see src/lib/fantasy/logo.ts); null = derived from the name. */
  logo: string | null;
  logoColor: string | null;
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
  imported: boolean;
  importedFrom: string | null;
  commissionerId: string;
  league: { id: string; name: string; regularSeasonWeeks: number; playoffTeams: number; playoffWeeks: number };
  /** The week lineups are being set for: the first unscored one (null once the season is over). */
  currentWeek: number | null;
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
  autoPilot: true,
  team: { select: { logo: true, logoColor: true, owner: { select: { id: true, displayName: true } } } },
} as const;

export async function getSeason(leagueId: string, year: number): Promise<SeasonView | null> {
  const s = await prisma.fantasyLeagueSeason.findUnique({
    where: { leagueId_year: { leagueId, year } },
    select: {
      id: true,
      year: true,
      status: true,
      imported: true,
      importedFrom: true,
      league: {
        select: { id: true, name: true, commissionerId: true, regularSeasonWeeks: true, playoffTeams: true, playoffWeeks: true, qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true, kSlots: true, defSlots: true, benchSlots: true },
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
  const rounds = rosterSize(s.league);
  const unscored = s.matchups.filter((m) => m.homeScore === null).map((m) => m.week);
  return {
    id: s.id,
    year: s.year,
    status: s.status,
    imported: s.imported,
    importedFrom: s.importedFrom,
    commissionerId: s.league.commissionerId,
    league: { id: s.league.id, name: s.league.name, regularSeasonWeeks: s.league.regularSeasonWeeks, playoffTeams: s.league.playoffTeams, playoffWeeks: s.league.playoffWeeks },
    currentWeek: s.status === "IN_SEASON" || s.status === "PLAYOFFS" ? (unscored.length ? Math.min(...unscored) : null) : null,
    teams: s.teamSeasons.map(({ team, ...t }) => ({ ...t, owner: team.owner, logo: team.logo, logoColor: team.logoColor })),
    matchups: s.matchups.map((m) => ({ id: m.id, week: m.week, homeId: m.homeTeamSeasonId, awayId: m.awayTeamSeasonId, homeScore: m.homeScore, awayScore: m.awayScore, isPlayoff: m.isPlayoff, playoffRound: m.playoffRound })),
    draft: s.draft ? { status: s.draft.status, picks: s.draft.picks, totalPicks: rounds * s.teamSeasons.length } : null,
  };
}

export type TeamRoster = {
  teamSeason: TeamSeasonView;
  season: { id: string; year: number; status: string; imported: boolean; leagueId: string; commissionerId: string; regularSeasonWeeks: number; playoffWeeks: number; rosterMax: number };
  /** Weeks this team has a scored lineup for. */
  scoredWeeks: number[];
  roster: { player: PlayerSummary; acquiredVia: string; pick: { round: number; pickNumber: number } | null }[];
};

export async function getTeamRoster(teamSeasonId: string): Promise<TeamRoster | null> {
  const t = await prisma.fantasyTeamSeason.findUnique({
    where: { id: teamSeasonId },
    select: {
      ...teamSeasonSelect,
      leagueSeason: {
        select: {
          id: true,
          year: true,
          status: true,
          imported: true,
          league: { select: { id: true, commissionerId: true, regularSeasonWeeks: true, playoffWeeks: true, qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true, kSlots: true, defSlots: true, benchSlots: true } },
        },
      },
      roster: { select: { acquiredVia: true, player: { select: playerSummarySelect } } },
      draftPicks: { select: { playerId: true, round: true, pickNumber: true } },
      lineups: { where: { points: { not: null } }, select: { week: true }, distinct: ["week"] },
    },
  });
  if (!t) return null;
  const { team, roster, draftPicks, leagueSeason, lineups, ...rest } = t;
  const badge = { logo: team.logo, logoColor: team.logoColor };
  const pickFor = new Map(draftPicks.map((p) => [p.playerId, { round: p.round, pickNumber: p.pickNumber }]));
  return {
    teamSeason: { ...rest, owner: team.owner, ...badge },
    season: {
      id: leagueSeason.id,
      year: leagueSeason.year,
      status: leagueSeason.status,
      imported: leagueSeason.imported,
      leagueId: leagueSeason.league.id,
      commissionerId: leagueSeason.league.commissionerId,
      regularSeasonWeeks: leagueSeason.league.regularSeasonWeeks,
      playoffWeeks: leagueSeason.league.playoffWeeks,
      rosterMax: rosterSize(leagueSeason.league),
    },
    scoredWeeks: lineups.map((l) => l.week).sort((a, b) => a - b),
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
  /** Sums over the seasons where the figure is known. */
  wins: number;
  losses: number;
  ties: number;
  pointsFor: number;
  playoffs: number;
  titles: number;
  bestSeason: { year: number; pointsFor: number } | null;
  /** Imported seasons that were entered without a record / without points — the sums above skip them. */
  unknownRecords: number;
  unknownPoints: number;
};

export type LeagueHistory = {
  franchises: FranchiseHistory[];
  /** franchises[i] vs franchises[j] all-time record, keyed "teamIdA|teamIdB". Played seasons only. */
  headToHead: Record<string, { wins: number; losses: number; ties: number }>;
  /** Seasons entered by hand from another platform, oldest first. */
  imported: { year: number; from: string | null }[];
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
        imported: true,
        importedFrom: true,
        teamSeasons: { select: { id: true, teamId: true, name: true, wins: true, losses: true, ties: true, pointsFor: true, madePlayoffs: true, isChampion: true } },
        matchups: { select: { week: true, homeTeamSeasonId: true, awayTeamSeasonId: true, homeScore: true, awayScore: true, isPlayoff: true } },
      },
    }),
  ]);

  const teamOf = new Map<string, string>(); // teamSeasonId → teamId
  const teamSeasonNames: LeagueHistory["teamSeasonNames"] = {};
  const franchises = new Map<string, FranchiseHistory>(
    teams.map((t) => [t.id, { teamId: t.id, name: t.name, owner: t.owner, seasons: 0, wins: 0, losses: 0, ties: 0, pointsFor: 0, playoffs: 0, titles: 0, bestSeason: null, unknownRecords: 0, unknownPoints: 0 }]),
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
      // Imported seasons can be missing any figure; sums count what's known and remember the gaps.
      if (ts.wins === null || ts.losses === null) f.unknownRecords++;
      else {
        f.wins += ts.wins;
        f.losses += ts.losses;
        f.ties += ts.ties ?? 0;
      }
      if (ts.madePlayoffs) f.playoffs++;
      if (ts.isChampion) {
        f.titles++;
        champions.push({ year: s.year, name: ts.name, teamId: ts.teamId });
      }
      if (ts.pointsFor === null) f.unknownPoints++;
      else {
        f.pointsFor += ts.pointsFor;
        if (!f.bestSeason || ts.pointsFor > f.bestSeason.pointsFor) f.bestSeason = { year: s.year, pointsFor: ts.pointsFor };
        if (s.status === "COMPLETE" && (!pointsRecord || ts.pointsFor > pointsRecord.pointsFor)) {
          pointsRecord = { year: s.year, name: ts.name, teamId: ts.teamId, pointsFor: ts.pointsFor };
        }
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
    imported: seasons.filter((s) => s.imported).map((s) => ({ year: s.year, from: s.importedFrom })),
    notable: notableMatchups(seasonGames, 3),
    teamSeasonNames,
  };
}

// ---------------------------------------------------------------------------------------
// Joining
// ---------------------------------------------------------------------------------------

export type JoinableLeague = {
  id: string;
  name: string;
  commissioner: { id: string; displayName: string };
  scoring: string;
  teamCount: number;
  maxTeams: number;
  openSpots: number;
  /** Set on the Invited tab: who asked you. */
  invitedBy?: { id: string; displayName: string };
};

const joinableSelect = {
  id: true,
  name: true,
  maxTeams: true,
  commissioner: { select: { id: true, displayName: true } },
  scoringRules: { select: { statKey: true, points: true } },
  teams: { select: { ownerId: true } },
} as const;

function toJoinable(l: {
  id: string;
  name: string;
  maxTeams: number;
  commissioner: { id: string; displayName: string };
  scoringRules: { statKey: string; points: number }[];
  teams: { ownerId: string | null }[];
}): JoinableLeague {
  const capacity = { teamCount: l.teams.length, unclaimed: l.teams.filter((t) => t.ownerId === null).length, maxTeams: l.maxTeams };
  return {
    id: l.id,
    name: l.name,
    commissioner: l.commissioner,
    scoring: scoringLabel(rulesFromRows(l.scoringRules)),
    teamCount: l.teams.length,
    maxTeams: l.maxTeams,
    openSpots: openSpots(capacity),
  };
}

/** Open-join leagues with room that the viewer isn't already in. */
export async function listOpenLeagues(viewerId: string): Promise<JoinableLeague[]> {
  const leagues = await prisma.fantasyLeague.findMany({
    where: { openJoin: true, teams: { none: { ownerId: viewerId } } },
    orderBy: { createdAt: "desc" },
    select: joinableSelect,
  });
  return leagues.map(toJoinable).filter((l) => l.openSpots > 0);
}

/** Pending invites addressed to the viewer (by account, or by the email on the account). */
export async function listInvitedLeagues(viewer: { id: string; email: string | null }): Promise<JoinableLeague[]> {
  const invites = await prisma.fantasyInvite.findMany({
    where: { acceptedAt: null, OR: [{ userId: viewer.id }, ...(viewer.email ? [{ email: viewer.email }] : [])] },
    orderBy: { createdAt: "desc" },
    select: { invitedBy: { select: { id: true, displayName: true } }, league: { select: joinableSelect } },
  });
  return invites.map((i) => ({ ...toJoinable(i.league), invitedBy: i.invitedBy }));
}

/** Pending invites a commissioner has sent, for the league page. */
export async function listPendingInvites(leagueId: string) {
  return prisma.fantasyInvite.findMany({
    where: { leagueId, acceptedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, email: true, createdAt: true, user: { select: { id: true, displayName: true } } },
  });
}

/** Leagues the viewer runs or plays in — the "your leagues" list. */
export async function listMyLeagues(viewerId: string): Promise<LeagueSummary[]> {
  const leagues = await prisma.fantasyLeague.findMany({
    where: { OR: [{ commissionerId: viewerId }, { teams: { some: { ownerId: viewerId } } }] },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      inviteCode: true,
      isPublic: true,
      openJoin: true,
      maxTeams: true,
      createdAt: true,
      _count: { select: { teams: true } },
      seasons: { select: { id: true, year: true, status: true, imported: true }, orderBy: { year: "desc" } },
    },
  });
  return leagues.map((l) => ({ id: l.id, name: l.name, inviteCode: l.inviteCode, isPublic: l.isPublic, openJoin: l.openJoin, maxTeams: l.maxTeams, teamCount: l._count.teams, seasons: l.seasons, createdAt: l.createdAt }));
}

// ---------------------------------------------------------------------------------------
// Top matches (homepage)
// ---------------------------------------------------------------------------------------

export type TopMatchup = {
  id: string;
  league: { id: string; name: string };
  year: number;
  week: number;
  isPlayoff: boolean;
  home: { name: string; score: number };
  away: { name: string; score: number };
  margin: number;
  upvotes: number;
  viewerUpvoted: boolean;
};

/**
 * Scored games from public leagues, best first: most upvoted, then closest. Byes and
 * unscored games never appear. Empty until a public league has played a week — which
 * is also what keeps the homepage tab hidden until leagues go public.
 */
export async function listTopMatchups(viewerId: string | null, limit = 10): Promise<TopMatchup[]> {
  const rows = await prisma.fantasyMatchup.findMany({
    where: {
      leagueSeason: { league: { isPublic: true } },
      homeScore: { not: null },
      awayScore: { not: null },
    },
    select: {
      id: true,
      week: true,
      isPlayoff: true,
      homeScore: true,
      awayScore: true,
      homeTeamSeasonId: true,
      awayTeamSeasonId: true,
      homeTeamSeason: { select: { name: true } },
      awayTeamSeason: { select: { name: true } },
      leagueSeason: { select: { year: true, league: { select: { id: true, name: true } } } },
      _count: { select: { upvotes: true } },
      upvotes: viewerId ? { where: { userId: viewerId }, select: { userId: true } } : false,
    },
    take: 200,
  });
  return rows
    .filter((m) => m.homeTeamSeasonId !== m.awayTeamSeasonId)
    .map((m) => ({
      id: m.id,
      league: m.leagueSeason.league,
      year: m.leagueSeason.year,
      week: m.week,
      isPlayoff: m.isPlayoff,
      home: { name: m.homeTeamSeason.name, score: m.homeScore! },
      away: { name: m.awayTeamSeason.name, score: m.awayScore! },
      margin: Math.round(Math.abs(m.homeScore! - m.awayScore!) * 100) / 100,
      upvotes: m._count.upvotes,
      viewerUpvoted: Array.isArray(m.upvotes) && m.upvotes.length > 0,
    }))
    .sort((a, b) => b.upvotes - a.upvotes || a.margin - b.margin || b.week - a.week)
    .slice(0, limit);
}

/** Whether the homepage should show the "Top matches" tab at all. */
export async function hasPublicMatchups(): Promise<boolean> {
  const n = await prisma.fantasyMatchup.count({ where: { leagueSeason: { league: { isPublic: true } }, homeScore: { not: null } } });
  return n > 0;
}

// ---------------------------------------------------------------------------------------
// Draft room
// ---------------------------------------------------------------------------------------

export const draftPoolSelect = { id: true, name: true, position: true, team: true, searchRank: true, photoUrl: true, injuryStatus: true } as const;
export type DraftPoolPlayer = Prisma.PlayerGetPayload<{ select: typeof draftPoolSelect }>;

export type DraftRoomTeam = { id: string; name: string; draftPosition: number; owner: { id: string; displayName: string } | null; autoPilot: boolean; logo: string | null; logoColor: string | null };
export type DraftRoomPick = { pickNumber: number; round: number; teamSeasonId: string; player: DraftPoolPlayer };
export type DraftRoomState = {
  seasonId: string;
  leagueId: string;
  leagueName: string;
  year: number;
  /** NOT_STARTED before the lottery; otherwise the FantasyDraft status. */
  status: "NOT_STARTED" | "SCHEDULED" | "IN_PROGRESS" | "PAUSED" | "COMPLETE";
  pickClockSeconds: number;
  /** ISO timestamps — this crosses a JSON boundary (the poll). */
  clockEndsAt: string | null;
  serverNow: string;
  rounds: number;
  totalPicks: number;
  slots: { qbSlots: number; rbSlots: number; wrSlots: number; teSlots: number; flexSlots: number; kSlots: number; defSlots: number; benchSlots: number };
  teams: DraftRoomTeam[];
  picks: DraftRoomPick[];
  onTheClock: DraftSlot | null;
  /** The next few picks after the current one, for the "up next" strip. */
  upcoming: DraftSlot[];
};

/** The whole room minus the player pool (which is fetched once, see listDraftPool). */
export async function getDraftRoom(seasonId: string): Promise<DraftRoomState | null> {
  const s = await prisma.fantasyLeagueSeason.findUnique({
    where: { id: seasonId },
    select: {
      id: true,
      year: true,
      league: { select: { id: true, name: true, qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true, kSlots: true, defSlots: true, benchSlots: true } },
      teamSeasons: {
        select: { id: true, name: true, draftPosition: true, autoPilot: true, team: { select: { logo: true, logoColor: true, owner: { select: { id: true, displayName: true } } } } },
        orderBy: [{ draftPosition: "asc" }, { name: "asc" }],
      },
      draft: {
        select: {
          status: true,
          pickClockSeconds: true,
          clockEndsAt: true,
          picks: { orderBy: { pickNumber: "asc" }, select: { pickNumber: true, round: true, teamSeasonId: true, player: { select: draftPoolSelect } } },
        },
      },
    },
  });
  if (!s) return null;
  const { id: leagueId, name: leagueName, ...slots } = s.league;
  const rounds = rosterSize(slots);
  const teams = s.teamSeasons.map((t) => ({ id: t.id, name: t.name, draftPosition: t.draftPosition ?? 0, owner: t.team.owner, autoPilot: t.autoPilot, logo: t.team.logo, logoColor: t.team.logoColor }));
  const order = s.draft ? snakeOrder(teams.map((t) => t.id), rounds) : [];
  const made = s.draft?.picks.length ?? 0;
  return {
    seasonId: s.id,
    leagueId,
    leagueName,
    year: s.year,
    status: s.draft?.status ?? "NOT_STARTED",
    pickClockSeconds: s.draft?.pickClockSeconds ?? PICK_CLOCK.default,
    clockEndsAt: s.draft?.clockEndsAt?.toISOString() ?? null,
    serverNow: new Date().toISOString(),
    rounds,
    totalPicks: rounds * teams.length,
    slots,
    teams,
    picks: s.draft?.picks ?? [],
    onTheClock: s.draft?.status === "COMPLETE" ? null : (order[made] ?? null),
    upcoming: order.slice(made + 1, made + 9),
  };
}

/** Every draftable player, best first. Fetched once per room visit; taken players are hidden client-side. */
export async function listDraftPool(): Promise<DraftPoolPlayer[]> {
  return prisma.player.findMany({
    where: { searchRank: { not: null } },
    orderBy: [{ searchRank: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    select: draftPoolSelect,
  });
}

// ---------------------------------------------------------------------------------------
// Lineups, box scores, free agents
// ---------------------------------------------------------------------------------------

/** `projected` stays null until a projections feed exists; the column is already in the UI. */
export type LineupEntryView = { player: PlayerSummary; slot: LineupSlot; points: number | null; projected: number | null };
export type LineupView = {
  teamSeasonId: string;
  week: number;
  saved: boolean;
  locked: boolean;
  slots: LineupSlots;
  entries: LineupEntryView[];
  totals: { starters: number; bench: number } | null;
};

/** A team's lineup for one week with full player rows, in display order. */
export async function getLineupView(teamSeasonId: string, week: number): Promise<LineupView | null> {
  const [lineup, team] = await Promise.all([
    loadLineup(teamSeasonId, week),
    prisma.fantasyTeamSeason.findUnique({
      where: { id: teamSeasonId },
      select: { leagueSeason: { select: { league: { select: { qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true, kSlots: true, defSlots: true, benchSlots: true, irSlots: true } } } } },
    }),
  ]);
  if (!lineup || !team) return null;
  const players = await prisma.player.findMany({ where: { id: { in: lineup.entries.map((e) => e.playerId) } }, select: playerSummarySelect });
  const byId = new Map(players.map((p) => [p.id, p]));
  const entries = sortLineup(lineup.entries.flatMap((e) => (byId.has(e.playerId) ? [{ player: byId.get(e.playerId)!, slot: e.slot, points: e.points, projected: null }] : [])));
  return {
    teamSeasonId,
    week,
    saved: lineup.saved,
    locked: lineup.locked,
    slots: team.leagueSeason.league,
    entries,
    totals: lineup.locked ? lineupTotals(entries) : null,
  };
}

export type MatchupDetail = {
  id: string;
  week: number;
  isPlayoff: boolean;
  playoffRound: number | null;
  scored: boolean;
  season: { id: string; year: number; leagueId: string; leagueName: string };
  home: { teamSeasonId: string; name: string; logo: string | null; logoColor: string | null; score: number | null; lineup: LineupView | null };
  away: { teamSeasonId: string; name: string; logo: string | null; logoColor: string | null; score: number | null; lineup: LineupView | null };
  upvotes: number;
};

/** One game with both lineups — the box score page. */
export async function getMatchupDetail(matchupId: string): Promise<MatchupDetail | null> {
  const m = await prisma.fantasyMatchup.findUnique({
    where: { id: matchupId },
    select: {
      id: true,
      week: true,
      isPlayoff: true,
      playoffRound: true,
      homeScore: true,
      awayScore: true,
      homeTeamSeason: { select: { id: true, name: true, team: { select: { logo: true, logoColor: true } } } },
      awayTeamSeason: { select: { id: true, name: true, team: { select: { logo: true, logoColor: true } } } },
      leagueSeason: { select: { id: true, year: true, league: { select: { id: true, name: true } } } },
      _count: { select: { upvotes: true } },
    },
  });
  if (!m) return null;
  const bye = m.homeTeamSeason.id === m.awayTeamSeason.id;
  const [home, away] = await Promise.all([getLineupView(m.homeTeamSeason.id, m.week), bye ? null : getLineupView(m.awayTeamSeason.id, m.week)]);
  return {
    id: m.id,
    week: m.week,
    isPlayoff: m.isPlayoff,
    playoffRound: m.playoffRound,
    scored: m.homeScore !== null && m.awayScore !== null,
    season: { id: m.leagueSeason.id, year: m.leagueSeason.year, leagueId: m.leagueSeason.league.id, leagueName: m.leagueSeason.league.name },
    home: { teamSeasonId: m.homeTeamSeason.id, name: m.homeTeamSeason.name, logo: m.homeTeamSeason.team.logo, logoColor: m.homeTeamSeason.team.logoColor, score: m.homeScore, lineup: home },
    away: { teamSeasonId: m.awayTeamSeason.id, name: m.awayTeamSeason.name, logo: m.awayTeamSeason.team.logo, logoColor: m.awayTeamSeason.team.logoColor, score: m.awayScore, lineup: away },
    upvotes: m._count.upvotes,
  };
}

/** Ranked players nobody in this season has rostered, best first. */
export async function listFreeAgents(seasonId: string, opts: { q?: string; position?: string; limit?: number } = {}): Promise<PlayerSummary[]> {
  const q = opts.q?.trim();
  return prisma.player.findMany({
    where: {
      searchRank: { not: null },
      ...(q ? { name: { contains: q, mode: "insensitive" } } : {}),
      ...(opts.position ? { position: opts.position } : {}),
      fantasyRosterEntries: { none: { teamSeason: { leagueSeasonId: seasonId } } },
    },
    orderBy: [{ searchRank: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    take: opts.limit ?? 25,
    select: playerSummarySelect,
  });
}

export type SeasonRoster = { id: string; name: string; players: { id: string; name: string; position: string }[] };

/** Every team's roster in a season, for the trade panel. */
export async function listSeasonRosters(seasonId: string): Promise<SeasonRoster[]> {
  const teams = await prisma.fantasyTeamSeason.findMany({
    where: { leagueSeasonId: seasonId },
    orderBy: { name: "asc" },
    select: { id: true, name: true, roster: { select: { player: { select: { id: true, name: true, position: true, searchRank: true } } } } },
  });
  return teams.map((t) => ({
    id: t.id,
    name: t.name,
    players: t.roster.map((r) => r.player).sort((a, b) => (a.searchRank ?? 9999) - (b.searchRank ?? 9999)).map(({ id, name, position }) => ({ id, name, position })),
  }));
}

/** The rows a commissioner typed in for one imported season, for the edit form. Null if none. */
export async function getImportedSeason(leagueId: string, year: number): Promise<{ id: string; importedFrom: string | null; rows: ImportedTeamRow[] } | null> {
  const season = await prisma.fantasyLeagueSeason.findUnique({
    where: { leagueId_year: { leagueId, year } },
    select: {
      id: true,
      imported: true,
      importedFrom: true,
      teamSeasons: { select: { teamId: true, name: true, wins: true, losses: true, ties: true, pointsFor: true, pointsAgainst: true, finalRank: true, madePlayoffs: true, isChampion: true } },
    },
  });
  if (!season?.imported) return null;
  return { id: season.id, importedFrom: season.importedFrom, rows: season.teamSeasons };
}

export type LeagueNavData = {
  id: string;
  name: string;
  commissionerId: string;
  /** Filled in by the layout: the viewer runs this league (admin or commissioner). */
  isCommissioner?: boolean;
  managerView?: boolean;
  /** The season the nav points at: the one under way, else the latest played/imported. */
  season: { year: number; status: string; imported: boolean; hasDraft: boolean } | null;
  /** The viewer's team in that season, if they own one. */
  myTeamSeasonId: string | null;
};

/** What the league-wide nav bar needs, in one query. */
export async function getLeagueNav(leagueId: string, viewerId: string): Promise<LeagueNavData | null> {
  const league = await prisma.fantasyLeague.findUnique({
    where: { id: leagueId },
    select: {
      id: true,
      name: true,
      commissionerId: true,
      seasons: {
        where: { imported: false },
        orderBy: { year: "desc" },
        take: 1,
        select: { year: true, status: true, imported: true, draft: { select: { id: true } }, teamSeasons: { where: { team: { ownerId: viewerId } }, select: { id: true } } },
      },
    },
  });
  if (!league) return null;
  const s = league.seasons[0];
  return {
    id: league.id,
    name: league.name,
    commissionerId: league.commissionerId,
    season: s ? { year: s.year, status: s.status, imported: s.imported, hasDraft: s.draft !== null } : null,
    myTeamSeasonId: s?.teamSeasons[0]?.id ?? null,
  };
}

export type TeamListEntry = TeamSeasonView & { rosterCount: number };

/** Every team in a season with its record, for the Teams page. */
export async function listSeasonTeams(leagueId: string, year: number): Promise<{ seasonId: string; status: string; imported: boolean; teams: TeamListEntry[] } | null> {
  const s = await prisma.fantasyLeagueSeason.findUnique({
    where: { leagueId_year: { leagueId, year } },
    select: {
      id: true,
      status: true,
      imported: true,
      teamSeasons: { select: { ...teamSeasonSelect, _count: { select: { roster: true } } }, orderBy: [{ wins: "desc" }, { pointsFor: "desc" }, { name: "asc" }] },
    },
  });
  if (!s) return null;
  return { seasonId: s.id, status: s.status, imported: s.imported, teams: s.teamSeasons.map(({ team, _count, ...t }) => ({ ...t, owner: team.owner, logo: team.logo, logoColor: team.logoColor, rosterCount: _count.roster })) };
}

export type TeamMatchupCard = {
  matchupId: string;
  week: number;
  isPlayoff: boolean;
  /** Null on a bye. */
  opponent: { teamSeasonId: string; name: string; logo: string | null; logoColor: string | null } | null;
  home: boolean;
  myScore: number | null;
  theirScore: number | null;
  scored: boolean;
};

export type TeamHeader = {
  waiverPriority: number | null;
  /** Every team in waiver order, first in line first. */
  waiverOrder: { teamSeasonId: string; name: string; priority: number }[];
  /** The week being played (or the last one, once the season is over). */
  current: TeamMatchupCard | null;
  next: TeamMatchupCard | null;
};

/** The strip at the top of a team page: waiver position, this week's game and the next one. */
export async function getTeamHeader(teamSeasonId: string): Promise<TeamHeader | null> {
  const team = await prisma.fantasyTeamSeason.findUnique({
    where: { id: teamSeasonId },
    select: {
      id: true,
      waiverPriority: true,
      leagueSeason: {
        select: {
          teamSeasons: { select: { id: true, name: true, waiverPriority: true }, orderBy: [{ waiverPriority: { sort: "asc", nulls: "last" } }, { name: "asc" }] },
          matchups: {
            where: { OR: [{ homeTeamSeasonId: teamSeasonId }, { awayTeamSeasonId: teamSeasonId }] },
            orderBy: { week: "asc" },
            select: {
              id: true,
              week: true,
              isPlayoff: true,
              homeScore: true,
              awayScore: true,
              homeTeamSeason: { select: { id: true, name: true, team: { select: { logo: true, logoColor: true } } } },
              awayTeamSeason: { select: { id: true, name: true, team: { select: { logo: true, logoColor: true } } } },
            },
          },
        },
      },
    },
  });
  if (!team) return null;

  const cards: TeamMatchupCard[] = team.leagueSeason.matchups.map((m) => {
    const home = m.homeTeamSeason.id === teamSeasonId;
    const other = home ? m.awayTeamSeason : m.homeTeamSeason;
    const bye = m.homeTeamSeason.id === m.awayTeamSeason.id;
    return {
      matchupId: m.id,
      week: m.week,
      isPlayoff: m.isPlayoff,
      opponent: bye ? null : { teamSeasonId: other.id, name: other.name, logo: other.team.logo, logoColor: other.team.logoColor },
      home,
      myScore: home ? m.homeScore : m.awayScore,
      theirScore: home ? m.awayScore : m.homeScore,
      scored: m.homeScore !== null && m.awayScore !== null,
    };
  });
  // "Current" is the first game without a score; once everything is played, the last one.
  const currentIndex = cards.findIndex((c) => !c.scored);
  const current = currentIndex >= 0 ? cards[currentIndex] : (cards.at(-1) ?? null);
  const next = currentIndex >= 0 ? (cards[currentIndex + 1] ?? null) : null;

  return {
    waiverPriority: team.waiverPriority,
    waiverOrder: team.leagueSeason.teamSeasons.map((t, i) => ({ teamSeasonId: t.id, name: t.name, priority: t.waiverPriority ?? i + 1 })),
    current,
    next,
  };
}
