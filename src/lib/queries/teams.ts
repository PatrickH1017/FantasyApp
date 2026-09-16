// Read-side queries for NFL teams (DESIGN_NOTES §14): the index, one team's page, and
// favourites. Records and schedules come from the NflGame rows the schedule job keeps —
// nothing here calls out to the web.
import "server-only";

import { prisma } from "@/lib/prisma";
import { seasonYearFor } from "@/lib/league-winner";
import { playerSummarySelect, type PlayerSummary } from "@/lib/queries/players";
import { CONFERENCES, DIVISIONS, buildTeamSchedule, computeRecord, conferenceSeeding, nextGame, type ScheduleGame, type Seeding, type TeamRecord, type TeamScheduleRow } from "@/lib/teams";
import type { Prisma } from "@/generated/prisma/client";

export const teamSelect = {
  id: true,
  name: true,
  city: true,
  nickname: true,
  conference: true,
  division: true,
  color: true,
  altColor: true,
  logoUrl: true,
} satisfies Prisma.TeamSelect;

export type TeamSummary = Prisma.TeamGetPayload<{ select: typeof teamSelect }>;

export type TeamWithRecord = TeamSummary & {
  record: TeamRecord;
  favoriteCount: number;
  /** Whether the viewer has this team as a favourite. Always false when signed out. */
  viewerFavorite: boolean;
};

/** One division's four teams, for the index. */
export type DivisionGroup = { conference: string; division: string; teams: TeamWithRecord[] };

/**
 * Every team with this season's record, grouped AFC/NFC then East → North → South → West
 * — the way standings read. One query for the teams, one for the season's games.
 */
export async function listTeams(viewerId: string | null = null, season: number = seasonYearFor()): Promise<DivisionGroup[]> {
  const [teams, games, favorites] = await Promise.all([
    prisma.team.findMany({ select: { ...teamSelect, _count: { select: { favorites: true } } } }),
    prisma.nflGame.findMany({ where: { season }, select: gameSelect }),
    viewerId ? prisma.favoriteTeam.findMany({ where: { userId: viewerId }, select: { teamId: true } }) : Promise.resolve([]),
  ]);
  const mine = new Set(favorites.map((f) => f.teamId));
  const withRecord: TeamWithRecord[] = teams.map(({ _count, ...t }) => ({
    ...t,
    record: computeRecord(games, t.id),
    favoriteCount: _count.favorites,
    viewerFavorite: mine.has(t.id),
  }));
  const groups: DivisionGroup[] = [];
  for (const conference of CONFERENCES) {
    for (const division of DIVISIONS) {
      const members = withRecord
        .filter((t) => t.conference === conference && t.division === division)
        // Standings order within the division: wins, then fewer losses, then name.
        .sort((a, b) => b.record.wins - a.record.wins || a.record.losses - b.record.losses || a.name.localeCompare(b.name));
      if (members.length) groups.push({ conference, division, teams: members });
    }
  }
  return groups;
}

const gameSelect = { week: true, homeTeam: true, awayTeam: true, kickoff: true, isOver: true, homeScore: true, awayScore: true } satisfies Prisma.NflGameSelect;

export type TeamPage = TeamWithRecord & {
  season: number;
  schedule: TeamScheduleRow[];
  next: ScheduleGame | null;
  /** Tracked players on the team, QB → RB → WR → TE, depth-chart order within a position. */
  roster: PlayerSummary[];
};

/** Everything the team page's header, schedule and roster need. Null when the code isn't a team. */
export async function getTeamPage(teamId: string, viewerId: string | null = null, season: number = seasonYearFor()): Promise<TeamPage | null> {
  const row = await prisma.team.findUnique({ where: { id: teamId }, select: { ...teamSelect, _count: { select: { favorites: true } } } });
  if (!row) return null;
  const { _count, ...team } = row;
  const [games, roster, favorite] = await Promise.all([
    prisma.nflGame.findMany({ where: { season, OR: [{ homeTeam: teamId }, { awayTeam: teamId }] }, select: gameSelect }),
    prisma.player.findMany({
      where: { team: teamId, isTracked: true },
      orderBy: [{ depthChartOrder: { sort: "asc", nulls: "last" } }, { searchRank: { sort: "asc", nulls: "last" } }, { name: "asc" }],
      select: playerSummarySelect,
    }),
    viewerId ? prisma.favoriteTeam.findUnique({ where: { userId_teamId: { userId: viewerId, teamId } }, select: { teamId: true } }) : Promise.resolve(null),
  ]);
  const order = new Map(["QB", "RB", "WR", "TE"].map((p, i) => [p, i]));
  roster.sort((a, b) => (order.get(a.position) ?? 9) - (order.get(b.position) ?? 9));
  return {
    ...team,
    record: computeRecord(games, teamId),
    favoriteCount: _count.favorites,
    viewerFavorite: Boolean(favorite),
    season,
    schedule: buildTeamSchedule(games, teamId),
    next: nextGame(games, teamId),
    roster,
  };
}

/** Just the row, for tag validation and small labels. */
export async function getTeam(teamId: string): Promise<TeamSummary | null> {
  return prisma.team.findUnique({ where: { id: teamId }, select: teamSelect });
}

/** The teams a person follows, in the order they added them — the profile's strip. */
export async function listFavoriteTeams(userId: string): Promise<TeamSummary[]> {
  const rows = await prisma.favoriteTeam.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { team: { select: teamSelect } } });
  return rows.map((r) => r.team);
}

export type FavoriteTeamStanding = TeamSummary & {
  record: TeamRecord;
  seeding: Seeding;
  /** The next unplayed game, for the "up next" line. */
  next: { opponent: string; home: boolean; kickoff: string } | null;
};

/**
 * The rail's "your teams" card (DESIGN_NOTES §11): each favourite's record and where it
 * sits in the playoff picture. Seeding needs every team's record, so this reads the whole
 * season's games once and seeds both conferences; cheap (one small table, ~270 rows).
 */
export async function listFavoriteTeamStandings(userId: string, season: number = seasonYearFor()): Promise<FavoriteTeamStanding[]> {
  const [favorites, teams, games] = await Promise.all([
    prisma.favoriteTeam.findMany({ where: { userId }, orderBy: { createdAt: "asc" }, select: { teamId: true } }),
    prisma.team.findMany({ select: teamSelect }),
    prisma.nflGame.findMany({ where: { season }, select: gameSelect }),
  ]);
  if (favorites.length === 0) return [];
  const withRecord = teams.map((t) => ({ ...t, record: computeRecord(games, t.id) }));
  const seeding = conferenceSeeding(withRecord);
  const byId = new Map(withRecord.map((t) => [t.id, t]));
  return favorites.flatMap(({ teamId }) => {
    const team = byId.get(teamId);
    const seed = seeding.get(teamId);
    if (!team || !seed) return [];
    const next = nextGame(games, teamId);
    return [
      {
        ...team,
        seeding: seed,
        next: next ? { opponent: next.homeTeam === teamId ? next.awayTeam : next.homeTeam, home: next.homeTeam === teamId, kickoff: next.kickoff.toISOString() } : null,
      },
    ];
  });
}
