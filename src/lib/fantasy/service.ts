// The fantasy season lifecycle against the database: open a season, run the draft, build
// the schedule, score weeks, seed and play the playoffs, crown a champion. Every rule
// (order, tiebreaks, seeding) comes from the pure modules next to this file; this file
// only reads and writes rows. No auth here — callers (the admin actions today, the
// commissioner/member actions later) own authorization. No `server-only` import on purpose:
// like the sync jobs, this also runs from tsx scripts (see CLAUDE.md).

import { prisma } from "@/lib/prisma";
import { autoPick, rosterSize, shuffle, snakeOrder } from "@/lib/fantasy/draft";
import { roundRobin } from "@/lib/fantasy/schedule";
import { computeStandings, nextPlayoffRound, seedPlayoffs, type ScoredMatchup } from "@/lib/fantasy/standings";

export type ServiceResult<T = object> = ({ ok: true } & T) | { ok: false; error: string };

// ---------------------------------------------------------------------------------------
// Season setup
// ---------------------------------------------------------------------------------------

/** Creates the season and a FantasyTeamSeason for every franchise the league has today. */
export async function openSeason(leagueId: string, year: number): Promise<ServiceResult<{ seasonId: string }>> {
  const league = await prisma.fantasyLeague.findUnique({
    where: { id: leagueId },
    select: { teams: { select: { id: true, name: true } }, seasons: { where: { year }, select: { id: true } } },
  });
  if (!league) return { ok: false, error: "League not found." };
  if (league.seasons.length > 0) return { ok: false, error: `The ${year} season already exists.` };
  if (league.teams.length < 2) return { ok: false, error: "Add at least two franchises first." };
  if (league.teams.length % 2 === 1) {
    return { ok: false, error: "An odd number of franchises means a bye every week — add one more (or remove one)." };
  }

  const season = await prisma.fantasyLeagueSeason.create({
    data: {
      leagueId,
      year,
      teamSeasons: { create: league.teams.map((t) => ({ teamId: t.id, name: t.name })) },
    },
    select: { id: true },
  });
  return { ok: true, seasonId: season.id };
}

// ---------------------------------------------------------------------------------------
// Draft
// ---------------------------------------------------------------------------------------

/** Draft lottery + an empty snake draft. Draft positions are random. */
export async function startDraft(seasonId: string): Promise<ServiceResult> {
  const season = await prisma.fantasyLeagueSeason.findUnique({
    where: { id: seasonId },
    select: { status: true, draft: { select: { id: true } }, teamSeasons: { select: { id: true } } },
  });
  if (!season) return { ok: false, error: "Season not found." };
  if (season.status !== "SETUP" || season.draft) return { ok: false, error: "The draft has already started." };

  const order = shuffle(season.teamSeasons.map((t) => t.id));
  await prisma.$transaction([
    ...order.map((id, i) => prisma.fantasyTeamSeason.update({ where: { id }, data: { draftPosition: i + 1 } })),
    prisma.fantasyDraft.create({ data: { leagueSeasonId: seasonId, status: "IN_PROGRESS" } }),
    prisma.fantasyLeagueSeason.update({ where: { id: seasonId }, data: { status: "DRAFTING" } }),
  ]);
  return { ok: true };
}

/**
 * Makes the next `count` picks on autopilot (best available by Sleeper rank, starters
 * first). This is the preview's stand-in for a live draft room; a real room would call
 * `makePick` per human pick and fall back to this on the clock. Finalizes the draft when
 * the last pick lands.
 */
export async function autoDraft(seasonId: string, count: number): Promise<ServiceResult<{ picked: number; complete: boolean }>> {
  const season = await prisma.fantasyLeagueSeason.findUnique({
    where: { id: seasonId },
    select: {
      status: true,
      league: { select: { qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true, benchSlots: true } },
      draft: { select: { id: true, status: true, picks: { select: { pickNumber: true, playerId: true, teamSeasonId: true, player: { select: { position: true } } } } } },
      teamSeasons: { select: { id: true, draftPosition: true }, orderBy: { draftPosition: "asc" } },
    },
  });
  if (!season?.draft || season.draft.status !== "IN_PROGRESS") return { ok: false, error: "The draft isn't running." };

  const rounds = rosterSize(season.league);
  const order = season.teamSeasons.map((t) => t.id);
  const slots = snakeOrder(order, rounds);
  const made = season.draft.picks;
  const takenIds = new Set(made.map((p) => p.playerId));
  const takenByTeam = new Map<string, Record<string, number>>();
  for (const p of made) {
    const counts = takenByTeam.get(p.teamSeasonId) ?? {};
    counts[p.player.position] = (counts[p.player.position] ?? 0) + 1;
    takenByTeam.set(p.teamSeasonId, counts);
  }

  const board = (
    await prisma.player.findMany({
      // Everyone with a rank — the tracked set plus the draft pool (see syncPlayers).
      where: { searchRank: { not: null }, id: { notIn: [...takenIds] } },
      orderBy: [{ searchRank: { sort: "asc", nulls: "last" } }, { name: "asc" }],
      select: { id: true, position: true },
    })
  ).slice();

  let picked = 0;
  const writes = [];
  for (const slot of slots.slice(made.length, made.length + count)) {
    const taken = takenByTeam.get(slot.teamSeasonId) ?? {};
    const choice = autoPick(board, taken, season.league);
    // The player pool can be smaller than teams × rounds (the site only tracks ~120
    // players today). When it runs dry the draft is over — rosters just come up short.
    if (!choice) break;
    board.splice(board.indexOf(choice), 1);
    taken[choice.position] = (taken[choice.position] ?? 0) + 1;
    takenByTeam.set(slot.teamSeasonId, taken);
    writes.push(
      prisma.fantasyDraftPick.create({
        data: { draftId: season.draft.id, round: slot.round, pickNumber: slot.pickNumber, teamSeasonId: slot.teamSeasonId, playerId: choice.id },
      }),
    );
    picked++;
  }
  if (writes.length > 0) await prisma.$transaction(writes);

  const boardExhausted = board.length === 0;
  const complete = made.length + picked >= slots.length || boardExhausted;
  if (complete) await finalizeDraft(seasonId, season.draft.id);
  return { ok: true, picked, complete };
}

/** Rosters from picks, the regular-season schedule, and the season goes live. */
async function finalizeDraft(seasonId: string, draftId: string): Promise<void> {
  const [picks, season] = await Promise.all([
    prisma.fantasyDraftPick.findMany({ where: { draftId }, select: { teamSeasonId: true, playerId: true } }),
    prisma.fantasyLeagueSeason.findUniqueOrThrow({
      where: { id: seasonId },
      select: { league: { select: { regularSeasonWeeks: true } }, teamSeasons: { select: { id: true }, orderBy: { draftPosition: "asc" } } },
    }),
  ]);
  const schedule = roundRobin(
    season.teamSeasons.map((t) => t.id),
    season.league.regularSeasonWeeks,
  );
  await prisma.$transaction([
    prisma.fantasyRosterEntry.createMany({
      data: picks.map((p) => ({ teamSeasonId: p.teamSeasonId, playerId: p.playerId, acquiredVia: "DRAFT" })),
      skipDuplicates: true,
    }),
    prisma.fantasyMatchup.createMany({
      data: schedule.map((g) => ({ leagueSeasonId: seasonId, week: g.week, homeTeamSeasonId: g.homeId, awayTeamSeasonId: g.awayId })),
    }),
    prisma.fantasyDraft.update({ where: { id: draftId }, data: { status: "COMPLETE" } }),
    prisma.fantasyLeagueSeason.update({ where: { id: seasonId }, data: { status: "IN_SEASON" } }),
  ]);
}

// ---------------------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------------------

/** Enter (or correct) one matchup's score by hand, then refresh the standings columns. */
export async function setMatchupScore(matchupId: string, homeScore: number, awayScore: number): Promise<ServiceResult> {
  const matchup = await prisma.fantasyMatchup.findUnique({ where: { id: matchupId }, select: { leagueSeasonId: true } });
  if (!matchup) return { ok: false, error: "Matchup not found." };
  await prisma.fantasyMatchup.update({ where: { id: matchupId }, data: { homeScore, awayScore } });
  await recomputeRecords(matchup.leagueSeasonId);
  return { ok: true };
}

/**
 * Preview stand-in for real scoring: each team's best lineup by Sleeper rank produces a
 * plausible score with some noise. Replaced by PlayerSeasonStat × scoring rules once a
 * stats feed exists — nothing downstream (standings, playoffs, history) changes.
 */
export async function simulateWeek(seasonId: string, week: number, random: () => number = Math.random): Promise<ServiceResult<{ scored: number }>> {
  const season = await prisma.fantasyLeagueSeason.findUnique({
    where: { id: seasonId },
    select: {
      league: { select: { qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true } },
      matchups: { where: { week }, select: { id: true, homeTeamSeasonId: true, awayTeamSeasonId: true } },
      teamSeasons: { select: { id: true, roster: { select: { player: { select: { position: true, searchRank: true } } } } } },
    },
  });
  if (!season) return { ok: false, error: "Season not found." };
  if (season.matchups.length === 0) return { ok: false, error: `No matchups in week ${week}.` };

  const strength = new Map<string, number>();
  for (const t of season.teamSeasons) strength.set(t.id, lineupStrength(t.roster.map((r) => r.player), season.league));
  const score = (teamId: string) => Math.round((strength.get(teamId) ?? 80) * (0.7 + random() * 0.6) * 100) / 100;

  // Playoff byes are stored as a team "against itself" and already settled — leave them.
  const games = season.matchups.filter((m) => m.homeTeamSeasonId !== m.awayTeamSeasonId);
  await prisma.$transaction(
    games.map((m) =>
      prisma.fantasyMatchup.update({
        where: { id: m.id },
        data: { homeScore: score(m.homeTeamSeasonId), awayScore: score(m.awayTeamSeasonId) },
      }),
    ),
  );
  await recomputeRecords(seasonId);
  return { ok: true, scored: games.length };
}

/** A rough expected weekly score: better-ranked starters are worth more. Preview only. */
function lineupStrength(
  players: { position: string; searchRank: number | null }[],
  slots: { qbSlots: number; rbSlots: number; wrSlots: number; teSlots: number; flexSlots: number },
): number {
  // Rank 1 ≈ 19 pts, rank 100 ≈ 9, deep bench ≈ 3: seven starters land around 90–140.
  const value = (rank: number | null) => Math.max(3, 19 - (rank ?? 400) / 10);
  const byPos = (pos: string) =>
    players.filter((p) => p.position === pos).sort((a, b) => (a.searchRank ?? 999) - (b.searchRank ?? 999));
  const starters: number[] = [];
  const pool: { position: string; searchRank: number | null }[] = [];
  for (const [pos, n] of [["QB", slots.qbSlots], ["RB", slots.rbSlots], ["WR", slots.wrSlots], ["TE", slots.teSlots]] as const) {
    const list = byPos(pos);
    starters.push(...list.slice(0, n).map((p) => value(p.searchRank)));
    if (pos !== "QB") pool.push(...list.slice(n));
  }
  pool.sort((a, b) => (a.searchRank ?? 999) - (b.searchRank ?? 999));
  starters.push(...pool.slice(0, slots.flexSlots).map((p) => value(p.searchRank)));
  return starters.reduce((a, b) => a + b, 0);
}

/** Standings columns on FantasyTeamSeason are a cache of the matchups — rebuild them. */
export async function recomputeRecords(seasonId: string): Promise<void> {
  const season = await prisma.fantasyLeagueSeason.findUniqueOrThrow({
    where: { id: seasonId },
    select: { teamSeasons: { select: { id: true } }, matchups: { select: matchupSelect } },
  });
  const table = computeStandings(
    season.teamSeasons.map((t) => t.id),
    season.matchups.map(toScored),
  );
  await prisma.$transaction(
    table.map((s) =>
      prisma.fantasyTeamSeason.update({
        where: { id: s.teamId },
        data: { wins: s.wins, losses: s.losses, ties: s.ties, pointsFor: s.pointsFor, pointsAgainst: s.pointsAgainst },
      }),
    ),
  );
}

const matchupSelect = {
  id: true,
  week: true,
  homeTeamSeasonId: true,
  awayTeamSeasonId: true,
  homeScore: true,
  awayScore: true,
  isPlayoff: true,
  playoffRound: true,
} as const;

export function toScored(m: {
  week: number;
  homeTeamSeasonId: string;
  awayTeamSeasonId: string;
  homeScore: number | null;
  awayScore: number | null;
  isPlayoff: boolean;
}): ScoredMatchup {
  return { week: m.week, homeId: m.homeTeamSeasonId, awayId: m.awayTeamSeasonId, homeScore: m.homeScore, awayScore: m.awayScore, isPlayoff: m.isPlayoff };
}

// ---------------------------------------------------------------------------------------
// Playoffs
// ---------------------------------------------------------------------------------------

/** Once every regular-season game is scored: seed the bracket and create round 1. */
export async function startPlayoffs(seasonId: string): Promise<ServiceResult> {
  const season = await prisma.fantasyLeagueSeason.findUnique({
    where: { id: seasonId },
    select: {
      status: true,
      league: { select: { regularSeasonWeeks: true, playoffTeams: true } },
      teamSeasons: { select: { id: true } },
      matchups: { select: matchupSelect },
    },
  });
  if (!season) return { ok: false, error: "Season not found." };
  if (season.status !== "IN_SEASON") return { ok: false, error: "The regular season isn't in progress." };
  const unscored = season.matchups.filter((m) => !m.isPlayoff && (m.homeScore === null || m.awayScore === null));
  if (unscored.length > 0) return { ok: false, error: `${unscored.length} regular-season games still need scores.` };

  const table = computeStandings(season.teamSeasons.map((t) => t.id), season.matchups.map(toScored));
  const bySeed = new Map(table.map((s) => [s.rank, s.teamId]));
  let pairings;
  try {
    pairings = seedPlayoffs(season.league.playoffTeams);
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
  const week = season.league.regularSeasonWeeks + 1;

  await prisma.$transaction([
    // Byes are stored as a matchup against oneself with a settled score so the bracket
    // shows them; they never count toward a record (isPlayoff) and advance automatically.
    ...pairings.map((p) =>
      prisma.fantasyMatchup.create({
        data: {
          leagueSeasonId: seasonId,
          week,
          isPlayoff: true,
          playoffRound: 1,
          homeTeamSeasonId: bySeed.get(p.homeSeed)!,
          awayTeamSeasonId: bySeed.get(p.awaySeed ?? p.homeSeed)!,
          ...(p.awaySeed === null ? { homeScore: 0, awayScore: 0 } : {}),
        },
      }),
    ),
    ...table.map((s) =>
      prisma.fantasyTeamSeason.update({
        where: { id: s.teamId },
        data: { madePlayoffs: s.rank <= season.league.playoffTeams, finalRank: s.rank > season.league.playoffTeams ? s.rank : null },
      }),
    ),
    prisma.fantasyLeagueSeason.update({ where: { id: seasonId }, data: { status: "PLAYOFFS" } }),
  ]);
  return { ok: true };
}

/** Tallies the current playoff round; creates the next one, or crowns the champion. */
export async function advancePlayoffs(seasonId: string): Promise<ServiceResult<{ outcome: "advanced" | "champion" }>> {
  const season = await prisma.fantasyLeagueSeason.findUnique({
    where: { id: seasonId },
    select: {
      status: true,
      league: { select: { playoffTeams: true } },
      teamSeasons: { select: { id: true } },
      matchups: { select: matchupSelect },
    },
  });
  if (!season || season.status !== "PLAYOFFS") return { ok: false, error: "The playoffs aren't running." };

  const playoff = season.matchups.filter((m) => m.isPlayoff);
  const round = Math.max(...playoff.map((m) => m.playoffRound ?? 1));
  const current = playoff.filter((m) => m.playoffRound === round);
  if (current.some((m) => m.homeScore === null || m.awayScore === null)) {
    return { ok: false, error: "Every game in this round needs a score first." };
  }

  // Seeds from the regular-season table (needed to re-seed the next round).
  const table = computeStandings(season.teamSeasons.map((t) => t.id), season.matchups.map(toScored));
  const seedOf = new Map(table.map((s) => [s.teamId, s.rank]));
  const bySeed = new Map(table.map((s) => [s.rank, s.teamId]));

  const winners = current.map((m) => {
    if (m.homeTeamSeasonId === m.awayTeamSeasonId) return m.homeTeamSeasonId; // bye
    // A tie in the playoffs goes to the better seed.
    if (m.homeScore! > m.awayScore!) return m.homeTeamSeasonId;
    if (m.awayScore! > m.homeScore!) return m.awayTeamSeasonId;
    return seedOf.get(m.homeTeamSeasonId)! < seedOf.get(m.awayTeamSeasonId)! ? m.homeTeamSeasonId : m.awayTeamSeasonId;
  });

  if (winners.length === 1) {
    const champion = winners[0];
    const final = current[0];
    const runnerUp = final.homeTeamSeasonId === champion ? final.awayTeamSeasonId : final.homeTeamSeasonId;
    await prisma.$transaction([
      prisma.fantasyTeamSeason.update({ where: { id: champion }, data: { isChampion: true, finalRank: 1 } }),
      prisma.fantasyTeamSeason.update({ where: { id: runnerUp }, data: { finalRank: 2 } }),
      prisma.fantasyLeagueSeason.update({ where: { id: seasonId }, data: { status: "COMPLETE" } }),
    ]);
    return { ok: true, outcome: "champion" };
  }

  const next = nextPlayoffRound(round, winners.map((id) => seedOf.get(id)!));
  const week = Math.max(...current.map((m) => m.week)) + 1;
  // Losers of this round get their final rank filled in (bottom of the remaining pool).
  const losers = current.filter((m) => m.homeTeamSeasonId !== m.awayTeamSeasonId).map((m) => (winners.includes(m.homeTeamSeasonId) ? m.awayTeamSeasonId : m.homeTeamSeasonId));
  const alive = winners.length;
  await prisma.$transaction([
    ...next.map((p) =>
      prisma.fantasyMatchup.create({
        data: {
          leagueSeasonId: seasonId,
          week,
          isPlayoff: true,
          playoffRound: round + 1,
          homeTeamSeasonId: bySeed.get(p.homeSeed)!,
          awayTeamSeasonId: bySeed.get(p.awaySeed ?? p.homeSeed)!,
        },
      }),
    ),
    ...losers
      .sort((a, b) => seedOf.get(a)! - seedOf.get(b)!)
      .map((id, i) => prisma.fantasyTeamSeason.update({ where: { id }, data: { finalRank: alive + 1 + i } })),
  ]);
  return { ok: true, outcome: "advanced" };
}

// ---------------------------------------------------------------------------------------
// Membership: invites and joining
// ---------------------------------------------------------------------------------------

/** Everything the join rules need to know about one person and one league. */
export async function getJoinContext(leagueId: string, viewer: { id: string; email: string | null }) {
  const league = await prisma.fantasyLeague.findUnique({
    where: { id: leagueId },
    select: {
      id: true,
      name: true,
      isPublic: true,
      maxTeams: true,
      inviteCode: true,
      teams: { select: { id: true, name: true, ownerId: true }, orderBy: { createdAt: "asc" } },
      seasons: { where: { status: { not: "COMPLETE" } }, select: { id: true } },
      invites: {
        where: { acceptedAt: null, OR: [{ userId: viewer.id }, ...(viewer.email ? [{ email: viewer.email }] : [])] },
        select: { id: true },
      },
    },
  });
  if (!league) return null;
  const capacity = {
    teamCount: league.teams.length,
    unclaimed: league.teams.filter((t) => t.ownerId === null).length,
    maxTeams: league.maxTeams,
  };
  return {
    league,
    capacity,
    isMember: league.teams.some((t) => t.ownerId === viewer.id),
    invited: league.invites.length > 0,
    seasonUnderway: league.seasons.length > 0,
  };
}

/**
 * Claim an unclaimed franchise, or create a new one when the league still has room and
 * no season is under way (a new franchise can't be slotted into a schedule mid-season).
 * `route` has already been checked by the caller.
 */
export async function joinLeague(
  leagueId: string,
  viewer: { id: string; email: string | null },
  choice: { teamId: string } | { teamName: string },
): Promise<ServiceResult<{ teamId: string }>> {
  const ctx = await getJoinContext(leagueId, viewer);
  if (!ctx) return { ok: false, error: "League not found." };
  if (ctx.isMember) return { ok: false, error: "You're already in this league." };

  let teamId: string;
  if ("teamId" in choice) {
    const team = ctx.league.teams.find((t) => t.id === choice.teamId);
    if (!team) return { ok: false, error: "That franchise doesn't exist." };
    if (team.ownerId) return { ok: false, error: "Someone already has that franchise." };
    await prisma.fantasyTeam.update({ where: { id: team.id }, data: { ownerId: viewer.id } });
    teamId = team.id;
  } else {
    if (ctx.capacity.teamCount >= ctx.league.maxTeams) return { ok: false, error: "This league is full — claim an open franchise instead." };
    if (ctx.seasonUnderway) return { ok: false, error: "A season is under way, so new franchises can't be added — claim an open one instead." };
    const name = choice.teamName.trim();
    if (!name) return { ok: false, error: "Name your team." };
    const team = await prisma.fantasyTeam.create({ data: { leagueId, ownerId: viewer.id, name }, select: { id: true } });
    teamId = team.id;
  }

  // Any invite to this person for this league is now used.
  await prisma.fantasyInvite.updateMany({
    where: { leagueId, acceptedAt: null, OR: [{ userId: viewer.id }, ...(viewer.email ? [{ email: viewer.email }] : [])] },
    data: { acceptedAt: new Date(), userId: viewer.id },
  });
  return { ok: true, teamId };
}

/** Invite one person by display name (an account) or email (account optional). */
export async function invite(
  leagueId: string,
  invitedById: string,
  target: { email: string } | { nameKey: string },
): Promise<ServiceResult<{ label: string }>> {
  let userId: string | null = null;
  let email: string | null = null;
  let label: string;
  if ("nameKey" in target) {
    const user = await prisma.user.findUnique({ where: { nameKey: target.nameKey }, select: { id: true, displayName: true } });
    if (!user) return { ok: false, error: "No account with that name. Invite them by email instead." };
    userId = user.id;
    label = user.displayName;
  } else {
    const user = await prisma.user.findUnique({ where: { email: target.email }, select: { id: true, displayName: true } });
    userId = user?.id ?? null;
    email = user ? null : target.email;
    label = user?.displayName ?? target.email;
  }

  if (userId) {
    const member = await prisma.fantasyTeam.findFirst({ where: { leagueId, ownerId: userId }, select: { id: true } });
    if (member) return { ok: false, error: `${label} is already in this league.` };
  }
  const existing = await prisma.fantasyInvite.findFirst({
    where: { leagueId, acceptedAt: null, ...(userId ? { userId } : { email: email! }) },
    select: { id: true },
  });
  if (existing) return { ok: false, error: `${label} is already invited.` };

  await prisma.fantasyInvite.create({ data: { leagueId, invitedById, userId, email } });
  return { ok: true, label };
}
