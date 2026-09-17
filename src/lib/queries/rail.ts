// The left-edge tab rail (DESIGN_NOTES §11): which tabs a signed-in person gets, and what
// the roster tab shows when opened. Desktop-only surface; reads only. A rail tab is a
// discriminated union so the next kind (communities, a scoreboard) is a new member plus
// a panel, not a rewrite.
import "server-only";

import { prisma } from "@/lib/prisma";
import { canModerate, type Actor } from "@/lib/permissions";
import { isStarterSlot, SLOT_LABELS, type LineupSlot } from "@/lib/fantasy/lineup";
import { getLineupView, seasonWeek } from "@/lib/queries/fantasy";

export type RailTab = {
  kind: "roster";
  /** The FantasyTeamSeason id — what the panel fetches by. */
  id: string;
  name: string;
  logo: string | null;
  logoColor: string | null;
  league: { id: string; name: string };
  year: number;
  /** The team's season record, for the panel header (DESIGN_NOTES §11). Null in an imported season. */
  record: { wins: number; losses: number; ties: number } | null;
};

/**
 * One roster tab per fantasy team the person owns in a season that is being played
 * (IN_SEASON or PLAYOFFS) — one tab per team, not a switcher, which is how the owner's
 * "tabs that take your rosters from your leagues" reads. Newest league first.
 */
export async function listRailTabs(userId: string): Promise<RailTab[]> {
  const rows = await prisma.fantasyTeamSeason.findMany({
    where: { team: { ownerId: userId }, leagueSeason: { status: { in: ["IN_SEASON", "PLAYOFFS"] } } },
    orderBy: [{ leagueSeason: { year: "desc" } }, { leagueSeason: { league: { createdAt: "desc" } } }],
    select: {
      id: true,
      name: true,
      wins: true,
      losses: true,
      ties: true,
      team: { select: { logo: true, logoColor: true } },
      leagueSeason: { select: { year: true, league: { select: { id: true, name: true } } } },
    },
  });
  return rows.map((r) => ({
    kind: "roster",
    id: r.id,
    name: r.name,
    logo: r.team.logo,
    logoColor: r.team.logoColor,
    league: r.leagueSeason.league,
    year: r.leagueSeason.year,
    record: r.wins === null || r.losses === null ? null : { wins: r.wins, losses: r.losses, ties: r.ties ?? 0 },
  }));
}

export type RailRosterRow = {
  slot: LineupSlot;
  slotLabel: string;
  starter: boolean;
  player: { id: string; name: string; position: string; team: string | null; photoUrl: string | null; injuryStatus: string | null };
  /** "scheduled" reads as a projection slot, "live"/"final" as points; "bye" scores nothing. */
  status: "scheduled" | "live" | "final" | "bye" | "unknown";
  /** "vs KC", "@ BUF", "BYE". */
  opponent: string | null;
  kickoff: string | null;
  /** Actual points: the frozen figure once the week is scored, else what the stat line is worth so far. */
  points: number | null;
  /** Null until a projections feed exists (DESIGN_NOTES §9 — no money spent). */
  projected: number | null;
};

export type RailRoster = {
  teamSeasonId: string;
  year: number;
  week: number;
  rows: RailRosterRow[];
  /** Starters' points so far. Null when nobody has a number yet (a week not started). */
  total: number | null;
  /** How many starters already have a number — so "12.4 so far" can say "3 of 9 played". */
  counted: number;
  starters: number;
  /** Any of the numbers come from the simulator or a scrambled trial feed. */
  simulated: boolean;
  href: string;
  /** The league around the team (DESIGN_NOTES §11): who else is in it, and where its pages are. */
  league: {
    id: string;
    name: string;
    year: number;
    members: { teamSeasonId: string; name: string; logo: string | null; logoColor: string | null; owner: string | null; record: string; isViewer: boolean }[];
  };
};

/**
 * The roster panel: this week's lineup for one of the viewer's teams with each player's
 * game state and points. Owners only (staff too) — the rail is personal, so a team the
 * viewer doesn't own is simply not found.
 */
export async function getRailRoster(teamSeasonId: string, viewer: Actor): Promise<RailRoster | null> {
  if (!viewer) return null;
  const team = await prisma.fantasyTeamSeason.findUnique({
    where: { id: teamSeasonId },
    select: {
      id: true,
      leagueSeasonId: true,
      team: { select: { ownerId: true } },
      leagueSeason: {
        select: {
          year: true,
          leagueId: true,
          league: { select: { name: true } },
          teamSeasons: {
            orderBy: [{ wins: "desc" }, { pointsFor: "desc" }, { name: "asc" }],
            select: { id: true, name: true, wins: true, losses: true, ties: true, team: { select: { logo: true, logoColor: true, ownerId: true, owner: { select: { username: true } } } } },
          },
        },
      },
    },
  });
  if (!team) return null;
  if (team.team.ownerId !== viewer.id && !canModerate(viewer)) return null;

  const current = await seasonWeek(team.leagueSeasonId);
  if (!current) return null;
  const lineup = await getLineupView(teamSeasonId, current.week);
  if (!lineup) return null;

  const rows: RailRosterRow[] = lineup.entries.map((e) => ({
    slot: e.slot,
    slotLabel: SLOT_LABELS[e.slot],
    starter: isStarterSlot(e.slot),
    player: {
      id: e.player.id,
      name: e.player.name,
      position: e.player.position,
      team: e.player.team,
      photoUrl: e.player.photoUrl,
      injuryStatus: e.player.injuryStatus,
    },
    status: e.stat?.status ?? "unknown",
    opponent: e.stat?.opponent ?? null,
    kickoff: e.stat?.kickoff?.toISOString() ?? null,
    points: e.points ?? e.stat?.points ?? null,
    projected: e.projected,
  }));
  const starters = rows.filter((r) => r.starter);
  const scored = starters.filter((r) => r.points !== null);
  return {
    teamSeasonId,
    year: current.year,
    week: current.week,
    rows,
    total: scored.length > 0 ? Math.round(scored.reduce((a, r) => a + (r.points ?? 0), 0) * 100) / 100 : null,
    counted: scored.length,
    starters: starters.length,
    simulated: lineup.entries.some((e) => e.stat?.simulated),
    href: `/fantasy/${team.leagueSeason.leagueId}/${team.leagueSeason.year}/teams/${teamSeasonId}`,
    league: {
      id: team.leagueSeason.leagueId,
      name: team.leagueSeason.league.name,
      year: team.leagueSeason.year,
      members: team.leagueSeason.teamSeasons.map((t) => ({
        teamSeasonId: t.id,
        name: t.name,
        logo: t.team.logo,
        logoColor: t.team.logoColor,
        owner: t.team.owner?.username ?? null,
        record: t.wins === null || t.losses === null ? "—" : `${t.wins}-${t.losses}${t.ties ? `-${t.ties}` : ""}`,
        isViewer: t.team.ownerId === viewer.id,
      })),
    },
  };
}
