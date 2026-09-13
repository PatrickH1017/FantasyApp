// One franchise across every season it has played — the career page. Kept apart from
// queries/fantasy.ts because it reads the other way round: a team first, seasons second.
import "server-only";

import { prisma } from "@/lib/prisma";

export type FranchiseSeason = {
  seasonId: string;
  teamSeasonId: string;
  year: number;
  /** The name it went by that year — franchises rename, and the history should show it. */
  name: string;
  wins: number | null;
  losses: number | null;
  ties: number | null;
  pointsFor: number | null;
  pointsAgainst: number | null;
  finalRank: number | null;
  madePlayoffs: boolean | null;
  isChampion: boolean;
  imported: boolean;
  mvp: { id: string; name: string; position: string } | null;
};

export type FranchiseCareer = {
  teamId: string;
  leagueId: string;
  leagueName: string;
  name: string;
  logo: string | null;
  logoColor: string | null;
  owner: { id: string; displayName: string } | null;
  seasons: FranchiseSeason[];
};

/** Every season this franchise has played, newest first. Null when the team isn't in the league. */
export async function getFranchiseCareer(leagueId: string, teamId: string): Promise<FranchiseCareer | null> {
  const team = await prisma.fantasyTeam.findFirst({
    where: { id: teamId, leagueId },
    select: {
      id: true,
      name: true,
      logo: true,
      logoColor: true,
      owner: { select: { id: true, displayName: true } },
      league: { select: { id: true, name: true } },
      seasons: {
        orderBy: { leagueSeason: { year: "desc" } },
        select: {
          id: true,
          name: true,
          wins: true,
          losses: true,
          ties: true,
          pointsFor: true,
          pointsAgainst: true,
          finalRank: true,
          madePlayoffs: true,
          isChampion: true,
          mvpPlayer: { select: { id: true, name: true, position: true } },
          leagueSeason: { select: { id: true, year: true, imported: true } },
        },
      },
    },
  });
  if (!team) return null;
  return {
    teamId: team.id,
    leagueId: team.league.id,
    leagueName: team.league.name,
    name: team.name,
    logo: team.logo,
    logoColor: team.logoColor,
    owner: team.owner,
    seasons: team.seasons.map((s) => ({
      seasonId: s.leagueSeason.id,
      teamSeasonId: s.id,
      year: s.leagueSeason.year,
      name: s.name,
      wins: s.wins,
      losses: s.losses,
      ties: s.ties,
      pointsFor: s.pointsFor,
      pointsAgainst: s.pointsAgainst,
      finalRank: s.finalRank,
      madePlayoffs: s.madePlayoffs,
      isChampion: s.isChampion,
      imported: s.leagueSeason.imported,
      mvp: s.mvpPlayer,
    })),
  };
}
