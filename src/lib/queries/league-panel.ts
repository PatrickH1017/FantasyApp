// The Hub's rail panel (DESIGN_NOTES §11): the league's polls, members and settings in one
// read, for the right rail while someone is on a league's pages. Same gate as the pages —
// staff anywhere, anyone in the public demo — applied by the route that calls this.
import "server-only";

import { prisma } from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { scoringLabel, visibilityLabel } from "@/lib/fantasy/membership";
import { rulesFromRows } from "@/lib/fantasy/scoring";
import { leagueViewer } from "@/lib/fantasy/viewer";

export type LeaguePollView = {
  id: string;
  question: string;
  createdAt: Date;
  closedAt: Date | null;
  total: number;
  options: { id: string; label: string; votes: number }[];
  viewerOptionId: string | null;
};

export type LeaguePanel = {
  league: { id: string; name: string; commissioner: { id: string; username: string } };
  /** The viewer runs the league (commissioner view) — can open and close polls. */
  canRun: boolean;
  /** The viewer owns a team here, runs it, or is staff — can vote. */
  canVote: boolean;
  polls: LeaguePollView[];
  members: { teamId: string; name: string; logo: string | null; logoColor: string | null; owner: { id: string; username: string } | null; isViewer: boolean }[];
  settings: { scoring: string; visibility: string; lineup: string; bench: string; season: string; maxTeams: number };
};

export async function getLeaguePanel(leagueId: string, user: SessionUser | null): Promise<LeaguePanel | null> {
  const league = await prisma.fantasyLeague.findUnique({
    where: { id: leagueId },
    select: {
      id: true,
      name: true,
      isPublic: true,
      openJoin: true,
      maxTeams: true,
      qbSlots: true,
      rbSlots: true,
      wrSlots: true,
      teSlots: true,
      flexSlots: true,
      kSlots: true,
      defSlots: true,
      benchSlots: true,
      irSlots: true,
      regularSeasonWeeks: true,
      playoffTeams: true,
      playoffWeeks: true,
      commissioner: { select: { id: true, username: true } },
      scoringRules: { select: { statKey: true, points: true } },
      teams: { orderBy: { name: "asc" }, select: { id: true, name: true, logo: true, logoColor: true, owner: { select: { id: true, username: true } } } },
      polls: {
        orderBy: { createdAt: "desc" },
        take: 12,
        select: {
          id: true,
          question: true,
          createdAt: true,
          closedAt: true,
          options: { orderBy: { order: "asc" }, select: { id: true, label: true, _count: { select: { votes: true } } } },
          votes: user ? { where: { userId: user.id }, select: { optionId: true }, take: 1 } : { where: { userId: "" }, select: { optionId: true }, take: 0 },
        },
      },
    },
  });
  if (!league) return null;
  const viewer = await leagueViewer(user, { commissionerId: league.commissioner.id });
  const ownsTeam = user !== null && league.teams.some((t) => t.owner?.id === user.id);
  const lineup = [
    ["QB", league.qbSlots],
    ["RB", league.rbSlots],
    ["WR", league.wrSlots],
    ["TE", league.teSlots],
    ["FLEX", league.flexSlots],
    ["K", league.kSlots],
    ["D/ST", league.defSlots],
  ]
    .filter(([, n]) => (n as number) > 0)
    .map(([slot, n]) => `${n} ${slot}`)
    .join(" · ");
  return {
    league: { id: league.id, name: league.name, commissioner: league.commissioner },
    canRun: viewer.canRun,
    canVote: viewer.isCommissioner || ownsTeam,
    polls: league.polls.map((p) => {
      const options = p.options.map((o) => ({ id: o.id, label: o.label, votes: o._count.votes }));
      return { id: p.id, question: p.question, createdAt: p.createdAt, closedAt: p.closedAt, total: options.reduce((a, o) => a + o.votes, 0), options, viewerOptionId: p.votes[0]?.optionId ?? null };
    }),
    members: league.teams.map((t) => ({ teamId: t.id, name: t.name, logo: t.logo, logoColor: t.logoColor, owner: t.owner, isViewer: user !== null && t.owner?.id === user.id })),
    settings: {
      scoring: scoringLabel(rulesFromRows(league.scoringRules)),
      visibility: visibilityLabel(league),
      lineup,
      bench: `${league.benchSlots} bench · ${league.irSlots} IR`,
      season: `${league.regularSeasonWeeks} weeks · ${league.playoffTeams} make the playoffs · ${league.playoffWeeks} playoff weeks`,
      maxTeams: league.maxTeams,
    },
  };
}
