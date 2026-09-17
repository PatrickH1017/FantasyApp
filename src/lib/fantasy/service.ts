// The fantasy season lifecycle against the database: open a season, run the draft (live
// room with a pick clock, or on autopilot), build the schedule, keep lineups, score weeks
// from per-player stat lines, move players (free agents, trades), seed and play the
// playoffs, crown a champion. Every rule
// (order, tiebreaks, seeding) comes from the pure modules next to this file; this file
// only reads and writes rows. No auth here — callers (the admin actions today, the
// commissioner/member actions later) own authorization. No `server-only` import on purpose:
// like the sync jobs, this also runs from tsx scripts (see CLAUDE.md).

import { Prisma, type FantasyDraftStatus } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { autoPick, rosterSize, shuffle, snakeOrder, type Draftable, type DraftSlot, type RosterSlots } from "@/lib/fantasy/draft";
import { normalizeImportedRows, validateImportedSeason, type ImportedTeamRow } from "@/lib/fantasy/history";
import { defaultLineup, lineupTotals, validateLineup, type Assignment, type LineupSlot } from "@/lib/fantasy/lineup";
import { roundRobin } from "@/lib/fantasy/schedule";
import { seasonYearFor } from "@/lib/league-winner";
import { rulesFromRows, scoreStatLine, statLineFromRow, statRowFromLine, type ScoringRules } from "@/lib/fantasy/scoring";
import { seedFrom, simulateStatLine } from "@/lib/fantasy/simulate";
import { computeStandings, effectivePlayoffTeams, nextPlayoffRound, seedPlayoffs, type ScoredMatchup } from "@/lib/fantasy/standings";
import { afterClaim, initialWaiverOrder } from "@/lib/fantasy/waivers";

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

export const PICK_CLOCK = { min: 15, max: 600, default: 90 } as const;

function clampClock(seconds: number | undefined): number {
  return Math.min(PICK_CLOCK.max, Math.max(PICK_CLOCK.min, Math.round(seconds ?? PICK_CLOCK.default)));
}

function clockFrom(seconds: number, now = Date.now()): Date {
  return new Date(now + seconds * 1000);
}

/** Draft lottery + an empty snake draft with the clock running on pick 1. Positions are random. */
export async function startDraft(seasonId: string, opts: { pickClockSeconds?: number } = {}): Promise<ServiceResult> {
  const season = await prisma.fantasyLeagueSeason.findUnique({
    where: { id: seasonId },
    select: { status: true, draft: { select: { id: true } }, teamSeasons: { select: { id: true } } },
  });
  if (!season) return { ok: false, error: "Season not found." };
  if (season.status !== "SETUP" || season.draft) return { ok: false, error: "The draft has already started." };

  const pickClockSeconds = clampClock(opts.pickClockSeconds);
  const order = shuffle(season.teamSeasons.map((t) => t.id));
  await prisma.$transaction([
    ...order.map((id, i) => prisma.fantasyTeamSeason.update({ where: { id }, data: { draftPosition: i + 1 } })),
    prisma.fantasyDraft.create({
      data: { leagueSeasonId: seasonId, status: "IN_PROGRESS", pickClockSeconds, clockEndsAt: clockFrom(pickClockSeconds) },
    }),
    prisma.fantasyLeagueSeason.update({ where: { id: seasonId }, data: { status: "DRAFTING" } }),
  ]);
  return { ok: true };
}

/** Everything a pick needs to know, loaded once per call. */
type DraftState = {
  seasonId: string;
  draft: { id: string; status: FantasyDraftStatus; clockEndsAt: Date | null; pickClockSeconds: number };
  slots: RosterSlots;
  /** The whole snake, in order. `order[picks.length]` is on the clock. */
  order: DraftSlot[];
  picks: { pickNumber: number; playerId: string; teamSeasonId: string; position: string }[];
  teams: Map<string, { autoPilot: boolean }>;
  takenIds: Set<string>;
  takenByTeam: Map<string, Record<string, number>>;
};

async function loadDraft(seasonId: string): Promise<DraftState | null> {
  const season = await prisma.fantasyLeagueSeason.findUnique({
    where: { id: seasonId },
    select: {
      league: { select: { qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true, kSlots: true, defSlots: true, benchSlots: true } },
      draft: {
        select: {
          id: true,
          status: true,
          clockEndsAt: true,
          pickClockSeconds: true,
          picks: { orderBy: { pickNumber: "asc" }, select: { pickNumber: true, playerId: true, teamSeasonId: true, player: { select: { position: true } } } },
        },
      },
      teamSeasons: { select: { id: true, autoPilot: true }, orderBy: { draftPosition: "asc" } },
    },
  });
  if (!season?.draft) return null;
  const picks = season.draft.picks.map((p) => ({ pickNumber: p.pickNumber, playerId: p.playerId, teamSeasonId: p.teamSeasonId, position: p.player.position }));
  const takenByTeam = new Map<string, Record<string, number>>();
  for (const p of picks) {
    const counts = takenByTeam.get(p.teamSeasonId) ?? {};
    counts[p.position] = (counts[p.position] ?? 0) + 1;
    takenByTeam.set(p.teamSeasonId, counts);
  }
  return {
    seasonId,
    draft: { id: season.draft.id, status: season.draft.status, clockEndsAt: season.draft.clockEndsAt, pickClockSeconds: season.draft.pickClockSeconds },
    slots: season.league,
    order: snakeOrder(
      season.teamSeasons.map((t) => t.id),
      rosterSize(season.league),
    ),
    picks,
    teams: new Map(season.teamSeasons.map((t) => [t.id, { autoPilot: t.autoPilot }])),
    takenIds: new Set(picks.map((p) => p.playerId)),
    takenByTeam,
  };
}

/** Read through a function so TypeScript doesn't narrow the status the picks just changed. */
function isComplete(state: DraftState): boolean {
  return state.draft.status === "COMPLETE";
}

function onTheClock(state: DraftState): DraftSlot | null {
  return state.order[state.picks.length] ?? null;
}

/** Everyone with a rank (the tracked set plus the draft pool) who hasn't been taken, best first. */
async function loadBoard(takenIds: Set<string>): Promise<Draftable[]> {
  return prisma.player.findMany({
    where: { searchRank: { not: null }, id: { notIn: [...takenIds] } },
    orderBy: [{ searchRank: { sort: "asc", nulls: "last" } }, { name: "asc" }],
    select: { id: true, position: true },
  });
}

/**
 * Writes one pick, then either starts the next team's clock or finalizes the draft.
 * Returns null when this pick number already exists — two people (or a person and the
 * clock) raced, and the other one won; the unique index on (draft, pickNumber) is the
 * arbiter.
 */
async function recordPick(state: DraftState, slot: DraftSlot, playerId: string, position: string): Promise<{ complete: boolean } | null> {
  try {
    await prisma.fantasyDraftPick.create({
      data: { draftId: state.draft.id, round: slot.round, pickNumber: slot.pickNumber, teamSeasonId: slot.teamSeasonId, playerId },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return null;
    throw err;
  }
  state.picks.push({ pickNumber: slot.pickNumber, playerId, teamSeasonId: slot.teamSeasonId, position });
  state.takenIds.add(playerId);
  const counts = state.takenByTeam.get(slot.teamSeasonId) ?? {};
  counts[position] = (counts[position] ?? 0) + 1;
  state.takenByTeam.set(slot.teamSeasonId, counts);

  if (state.picks.length >= state.order.length) {
    await finalizeDraft(state.seasonId, state.draft.id);
    state.draft.status = "COMPLETE";
    state.draft.clockEndsAt = null;
    return { complete: true };
  }
  // A paused draft keeps no clock; picks made while paused (the commissioner filling in)
  // don't start one either.
  const clockEndsAt = state.draft.status === "IN_PROGRESS" ? clockFrom(state.draft.pickClockSeconds) : null;
  await prisma.fantasyDraft.update({ where: { id: state.draft.id }, data: { clockEndsAt } });
  state.draft.clockEndsAt = clockEndsAt;
  return { complete: false };
}

/** A pick made by a person in the draft room, for the team on the clock. */
export async function makePick(seasonId: string, teamSeasonId: string, playerId: string): Promise<ServiceResult<{ complete: boolean }>> {
  const state = await loadDraft(seasonId);
  if (!state) return { ok: false, error: "The draft hasn't started." };
  if (state.draft.status === "PAUSED") return { ok: false, error: "The draft is paused." };
  if (state.draft.status !== "IN_PROGRESS") return { ok: false, error: "The draft isn't running." };
  const slot = onTheClock(state);
  if (!slot) return { ok: false, error: "The draft is over." };
  if (slot.teamSeasonId !== teamSeasonId) return { ok: false, error: "It isn't this team's pick." };
  if (state.takenIds.has(playerId)) return { ok: false, error: "That player has already been drafted." };
  const player = await prisma.player.findUnique({ where: { id: playerId }, select: { id: true, position: true, searchRank: true } });
  if (!player || player.searchRank === null) return { ok: false, error: "That player isn't in the draft pool." };

  const result = await recordPick(state, slot, player.id, player.position);
  if (!result) return { ok: false, error: "That pick was just made — refresh and try again." };
  return { ok: true, complete: result.complete };
}

/** Best available for the team on the clock. Shared by the clock, autopilot and the admin buttons. */
async function autoPickNow(state: DraftState, board: Draftable[]): Promise<{ complete: boolean } | null> {
  const slot = onTheClock(state);
  if (!slot) return { complete: true };
  const rounds = rosterSize(state.slots);
  const made = state.picks.filter((p) => p.teamSeasonId === slot.teamSeasonId).length;
  const choice = autoPick(board, state.takenByTeam.get(slot.teamSeasonId) ?? {}, state.slots, rounds - made);
  // The pool can run dry before every roster is full; the draft just ends there.
  if (!choice) {
    await finalizeDraft(state.seasonId, state.draft.id);
    state.draft.status = "COMPLETE";
    return { complete: true };
  }
  board.splice(board.indexOf(choice), 1);
  return recordPick(state, slot, choice.id, choice.position);
}

/**
 * The draft room's heartbeat, run on every poll: while the team on the clock is on
 * autopilot or its clock has run out, pick for it. Each auto pick hands the next team a
 * fresh clock, so one expired clock means exactly one pick — unless the next teams are
 * on autopilot too. Does nothing when nothing is due.
 */
export async function runDraftClock(seasonId: string, now = new Date()): Promise<ServiceResult<{ picked: number; complete: boolean }>> {
  const state = await loadDraft(seasonId);
  if (!state) return { ok: false, error: "The draft hasn't started." };
  if (state.draft.status !== "IN_PROGRESS") return { ok: true, picked: 0, complete: state.draft.status === "COMPLETE" };

  let board: Draftable[] | null = null;
  let picked = 0;
  for (;;) {
    const slot = onTheClock(state);
    if (!slot) break;
    const expired = state.draft.clockEndsAt !== null && state.draft.clockEndsAt.getTime() <= now.getTime();
    if (!expired && !state.teams.get(slot.teamSeasonId)?.autoPilot) break;
    board ??= await loadBoard(state.takenIds);
    const result = await autoPickNow(state, board);
    if (!result) break; // someone else made this pick between our read and our write
    picked++;
    if (result.complete) break;
  }
  return { ok: true, picked, complete: isComplete(state) };
}

/**
 * The commissioner's fast-forward: the next `count` picks on autopilot regardless of
 * clocks. Works while paused too (that's how you fill in for a no-show without the room
 * racing you).
 */
export async function autoDraft(seasonId: string, count: number): Promise<ServiceResult<{ picked: number; complete: boolean }>> {
  const state = await loadDraft(seasonId);
  if (!state) return { ok: false, error: "The draft hasn't started." };
  if (state.draft.status === "COMPLETE") return { ok: false, error: "The draft is over." };
  const board = await loadBoard(state.takenIds);
  let picked = 0;
  for (let i = 0; i < count; i++) {
    const result = await autoPickNow(state, board);
    if (!result) break;
    picked++;
    if (result.complete) break;
  }
  return { ok: true, picked, complete: isComplete(state) };
}

export async function pauseDraft(seasonId: string): Promise<ServiceResult> {
  const draft = await prisma.fantasyDraft.findUnique({ where: { leagueSeasonId: seasonId }, select: { id: true, status: true } });
  if (!draft || draft.status !== "IN_PROGRESS") return { ok: false, error: "The draft isn't running." };
  await prisma.fantasyDraft.update({ where: { id: draft.id }, data: { status: "PAUSED", clockEndsAt: null } });
  return { ok: true };
}

/** Back on the clock — whoever's up gets a full clock from now. */
export async function resumeDraft(seasonId: string): Promise<ServiceResult> {
  const draft = await prisma.fantasyDraft.findUnique({ where: { leagueSeasonId: seasonId }, select: { id: true, status: true, pickClockSeconds: true } });
  if (!draft || draft.status !== "PAUSED") return { ok: false, error: "The draft isn't paused." };
  await prisma.fantasyDraft.update({ where: { id: draft.id }, data: { status: "IN_PROGRESS", clockEndsAt: clockFrom(draft.pickClockSeconds) } });
  return { ok: true };
}

/** Autopilot: the team picks the moment it's on the clock (until switched off). */
export async function setAutoPilot(teamSeasonId: string, on: boolean): Promise<ServiceResult> {
  const team = await prisma.fantasyTeamSeason.findUnique({ where: { id: teamSeasonId }, select: { id: true } });
  if (!team) return { ok: false, error: "Team not found." };
  await prisma.fantasyTeamSeason.update({ where: { id: teamSeasonId }, data: { autoPilot: on } });
  return { ok: true };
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
  // Waivers open in reverse draft order — last picker is first in line.
  const waiverOrder = initialWaiverOrder(season.teamSeasons.map((t) => t.id));
  await prisma.$transaction([
    ...waiverOrder.map((id, i) => prisma.fantasyTeamSeason.update({ where: { id }, data: { waiverPriority: i + 1 } })),
    prisma.fantasyRosterEntry.createMany({
      data: picks.map((p) => ({ teamSeasonId: p.teamSeasonId, playerId: p.playerId, acquiredVia: "DRAFT" })),
      skipDuplicates: true,
    }),
    prisma.fantasyMatchup.createMany({
      data: schedule.map((g) => ({ leagueSeasonId: seasonId, week: g.week, homeTeamSeasonId: g.homeId, awayTeamSeasonId: g.awayId })),
    }),
    prisma.fantasyDraft.update({ where: { id: draftId }, data: { status: "COMPLETE", clockEndsAt: null } }),
    prisma.fantasyLeagueSeason.update({ where: { id: seasonId }, data: { status: "IN_SEASON" } }),
  ]);
}

// ---------------------------------------------------------------------------------------
// Lineups
// ---------------------------------------------------------------------------------------

const lineupPlayerSelect = { id: true, position: true, searchRank: true, injuryStatus: true } as const;

export type LoadedLineup = {
  week: number;
  /** Rows exist in the database (an owner saved it, or the week was scored). */
  saved: boolean;
  /** The week has been scored: points are final and the lineup can't change. */
  locked: boolean;
  entries: { playerId: string; slot: LineupSlot; points: number | null }[];
};

/**
 * A team's lineup for one week: the saved rows if there are any, otherwise the default
 * lineup for the roster as it stands. Locked once any entry has points (the week was
 * scored) — the roster may have changed since, so a scored lineup is never re-derived.
 */
export async function loadLineup(teamSeasonId: string, week: number): Promise<LoadedLineup | null> {
  const team = await prisma.fantasyTeamSeason.findUnique({
    where: { id: teamSeasonId },
    select: {
      leagueSeason: { select: { league: { select: { qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true, kSlots: true, defSlots: true, benchSlots: true, irSlots: true } } } },
      roster: { select: { player: { select: lineupPlayerSelect } } },
      lineups: { where: { week }, select: { playerId: true, slot: true, points: true } },
    },
  });
  if (!team) return null;
  const saved = team.lineups.length > 0;
  const locked = team.lineups.some((e) => e.points !== null);
  if (locked) return { week, saved, locked, entries: team.lineups };

  // Roster moves since the save (an add/drop, a trade) leave the saved rows stale: keep
  // the slots that still apply, bench newcomers, drop anyone gone.
  const roster = team.roster.map((r) => r.player);
  const rosterIds = new Set(roster.map((p) => p.id));
  const savedSlot = new Map(team.lineups.filter((e) => rosterIds.has(e.playerId)).map((e) => [e.playerId, e.slot]));
  const base = saved ? roster.map((p) => ({ playerId: p.id, slot: savedSlot.get(p.id) ?? ("BN" as LineupSlot) })) : defaultLineup(roster, team.leagueSeason.league);
  // A stale save can violate the rules (a traded-for RB benched is fine; a slot count isn't
  // affected) — but if it somehow does, fall back to the default rather than show garbage.
  const entries = validateLineup(base, roster, team.leagueSeason.league) === null ? base : defaultLineup(roster, team.leagueSeason.league);
  return { week, saved, locked, entries: entries.map((e) => ({ ...e, points: null })) };
}

/** Save a week's lineup. Every rostered player, one slot each; refused once the week is scored. */
export async function saveLineup(teamSeasonId: string, week: number, assignments: Assignment[]): Promise<ServiceResult> {
  const team = await prisma.fantasyTeamSeason.findUnique({
    where: { id: teamSeasonId },
    select: {
      leagueSeason: { select: { status: true, league: { select: { qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true, kSlots: true, defSlots: true, benchSlots: true, irSlots: true, regularSeasonWeeks: true, playoffWeeks: true } } } },
      roster: { select: { player: { select: lineupPlayerSelect } } },
      lineups: { where: { week }, select: { points: true } },
    },
  });
  if (!team) return { ok: false, error: "Team not found." };
  const league = team.leagueSeason.league;
  if (week < 1 || week > league.regularSeasonWeeks + league.playoffWeeks) return { ok: false, error: "No such week." };
  if (team.leagueSeason.status === "SETUP" || team.leagueSeason.status === "DRAFTING") return { ok: false, error: "Lineups open once the draft is done." };
  if (team.lineups.some((e) => e.points !== null)) return { ok: false, error: `Week ${week} has been scored — that lineup is final.` };
  const roster = team.roster.map((r) => r.player);
  const problem = validateLineup(assignments, roster, league);
  if (problem) return { ok: false, error: problem };

  await prisma.$transaction([
    prisma.fantasyLineupEntry.deleteMany({ where: { teamSeasonId, week } }),
    prisma.fantasyLineupEntry.createMany({ data: assignments.map((a) => ({ teamSeasonId, week, playerId: a.playerId, slot: a.slot })) }),
  ]);
  return { ok: true };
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
 * Score a week the way a real one is scored: every player's stat line for that NFL week
 * (PlayerWeekStat — simulated until a feed exists, see simulate.ts) × this league's rules,
 * summed over each team's starters. Lineups are frozen with each player's points so the
 * box score is permanent. Manual corrections still go through setMatchupScore.
 */
export async function scoreWeek(seasonId: string, week: number): Promise<ServiceResult<{ scored: number }>> {
  const season = await prisma.fantasyLeagueSeason.findUnique({
    where: { id: seasonId },
    select: {
      year: true,
      league: { select: { scoringRules: { select: { statKey: true, points: true } } } },
      matchups: { where: { week }, select: { id: true, homeTeamSeasonId: true, awayTeamSeasonId: true } },
    },
  });
  if (!season) return { ok: false, error: "Season not found." };
  if (season.matchups.length === 0) return { ok: false, error: `No matchups in week ${week}.` };
  const rules = rulesFromRows(season.league.scoringRules);

  // Playoff byes are stored as a team "against itself" and already settled — leave them.
  const games = season.matchups.filter((m) => m.homeTeamSeasonId !== m.awayTeamSeasonId);
  const teamIds = [...new Set(games.flatMap((m) => [m.homeTeamSeasonId, m.awayTeamSeasonId]))];
  const totals = new Map<string, number>();
  for (const teamSeasonId of teamIds) {
    const lineup = await loadLineup(teamSeasonId, week);
    if (!lineup) continue;
    const points = await pointsFor(lineup.entries.map((e) => e.playerId), season.year, week, rules);
    const entries = lineup.entries.map((e) => ({ ...e, points: points.get(e.playerId) ?? 0 }));
    await prisma.$transaction([
      prisma.fantasyLineupEntry.deleteMany({ where: { teamSeasonId, week } }),
      prisma.fantasyLineupEntry.createMany({ data: entries.map((e) => ({ teamSeasonId, week, playerId: e.playerId, slot: e.slot, points: e.points })) }),
    ]);
    totals.set(teamSeasonId, lineupTotals(entries).starters);
  }

  await prisma.$transaction(
    games.map((m) =>
      prisma.fantasyMatchup.update({
        where: { id: m.id },
        data: { homeScore: totals.get(m.homeTeamSeasonId) ?? 0, awayScore: totals.get(m.awayTeamSeasonId) ?? 0 },
      }),
    ),
  );
  await recomputeRecords(seasonId);
  return { ok: true, scored: games.length };
}


/**
 * Each player's points for one NFL week under one league's rules. Stat lines come from
 * PlayerWeekStat; a player without a row for that week gets a simulated one written
 * (once, globally — the next league to score him reads the same line).
 */
async function pointsFor(playerIds: string[], season: number, week: number, rules: ScoringRules): Promise<Map<string, number>> {
  const [players, rows] = await Promise.all([
    prisma.player.findMany({ where: { id: { in: playerIds } }, select: lineupPlayerSelect }),
    prisma.playerWeekStat.findMany({ where: { season, week, playerId: { in: playerIds } } }),
  ]);
  const existing = new Map(rows.map((r) => [r.playerId, r]));
  const missing = players.filter((p) => !existing.has(p.id));
  if (missing.length > 0) {
    const created = missing.map((p) => ({ playerId: p.id, season, week, ...statRowFromLine(simulateStatLine(p, seedFrom(p.id, season, week))), simulated: true, source: null }));
    // Two leagues scoring the same week at once can both try to write a player's line;
    // the lines are identical (same seed), so skipping duplicates is exact.
    await prisma.playerWeekStat.createMany({ data: created, skipDuplicates: true });
    for (const row of created) existing.set(row.playerId, { ...row, updatedAt: new Date() });
  }
  const points = new Map<string, number>();
  for (const [playerId, row] of existing) points.set(playerId, scoreStatLine(statLineFromRow(row), rules));
  return points;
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
  const size = effectivePlayoffTeams(season.league.playoffTeams, season.teamSeasons.length);
  if (!size) return { ok: false, error: "Playoffs need at least four teams." };
  const pairings = seedPlayoffs(size);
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
        data: { madePlayoffs: s.rank <= size, finalRank: s.rank > size ? s.rank : null },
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
// Roster moves: free agents and trades
// ---------------------------------------------------------------------------------------

/** Roster size a team may carry: starters + bench, plus IR only for players ruled out. */
async function rosterRoom(teamSeasonId: string) {
  const team = await prisma.fantasyTeamSeason.findUnique({
    where: { id: teamSeasonId },
    select: {
      leagueSeasonId: true,
      leagueSeason: { select: { status: true, league: { select: { qbSlots: true, rbSlots: true, wrSlots: true, teSlots: true, flexSlots: true, kSlots: true, defSlots: true, benchSlots: true, irSlots: true } } } },
      roster: { select: { playerId: true, player: { select: lineupPlayerSelect } } },
    },
  });
  if (!team) return null;
  const max = rosterSize(team.leagueSeason.league);
  return { ...team, max, size: team.roster.length };
}

/**
 * Pick up a free agent, dropping someone if the roster is full. Anyone with a rank who
 * isn't on a roster in this season is a free agent — first come, first served (waiver
 * priority is future scope).
 */
export async function addFreeAgent(teamSeasonId: string, playerId: string, dropPlayerId: string | null): Promise<ServiceResult<{ added: string; dropped: string | null }>> {
  const team = await rosterRoom(teamSeasonId);
  if (!team) return { ok: false, error: "Team not found." };
  if (team.leagueSeason.status !== "IN_SEASON" && team.leagueSeason.status !== "PLAYOFFS") return { ok: false, error: "Roster moves open once the season is under way." };
  if (team.roster.some((r) => r.playerId === playerId)) return { ok: false, error: "He's already on your roster." };
  const [player, rostered] = await Promise.all([
    prisma.player.findUnique({ where: { id: playerId }, select: { id: true, name: true, searchRank: true } }),
    prisma.fantasyRosterEntry.findFirst({ where: { playerId, teamSeason: { leagueSeasonId: team.leagueSeasonId } }, select: { teamSeason: { select: { name: true } } } }),
  ]);
  if (!player || player.searchRank === null) return { ok: false, error: "That player isn't in the player pool." };
  if (rostered) return { ok: false, error: `${player.name} is on ${rostered.teamSeason.name}.` };
  if (dropPlayerId && !team.roster.some((r) => r.playerId === dropPlayerId)) return { ok: false, error: "That player isn't on your roster." };
  if (!dropPlayerId && team.size >= team.max) return { ok: false, error: `Your roster is full (${team.max}) — drop someone to make room.` };

  let droppedName: string | null = null;
  if (dropPlayerId) {
    droppedName = (await prisma.player.findUnique({ where: { id: dropPlayerId }, select: { name: true } }))?.name ?? null;
  }
  // A pickup is a claim: this team drops to the back of the waiver order.
  const order = (
    await prisma.fantasyTeamSeason.findMany({
      where: { leagueSeasonId: team.leagueSeasonId },
      orderBy: [{ waiverPriority: { sort: "asc", nulls: "last" } }, { name: "asc" }],
      select: { id: true },
    })
  ).map((t) => t.id);
  const nextOrder = afterClaim(order, teamSeasonId);
  await prisma.$transaction([
    ...(dropPlayerId ? [prisma.fantasyRosterEntry.delete({ where: { teamSeasonId_playerId: { teamSeasonId, playerId: dropPlayerId } } })] : []),
    prisma.fantasyRosterEntry.create({ data: { teamSeasonId, playerId, acquiredVia: "FREE_AGENT" } }),
    ...nextOrder.map((id, i) => prisma.fantasyTeamSeason.update({ where: { id }, data: { waiverPriority: i + 1 } })),
    // Unscored lineups that still list the dropped player go stale; loadLineup() heals them.
  ]);
  await voidOffersWith(team.leagueSeasonId, dropPlayerId ? [playerId, dropPlayerId] : [playerId]);
  return { ok: true, added: player.name, dropped: droppedName };
}

/** Release a player to free agency. */
export async function dropPlayer(teamSeasonId: string, playerId: string): Promise<ServiceResult<{ dropped: string }>> {
  const team = await rosterRoom(teamSeasonId);
  if (!team) return { ok: false, error: "Team not found." };
  if (team.leagueSeason.status !== "IN_SEASON" && team.leagueSeason.status !== "PLAYOFFS") return { ok: false, error: "Roster moves open once the season is under way." };
  const entry = team.roster.find((r) => r.playerId === playerId);
  if (!entry) return { ok: false, error: "That player isn't on this roster." };
  const name = (await prisma.player.findUnique({ where: { id: playerId }, select: { name: true } }))?.name ?? "Player";
  await prisma.fantasyRosterEntry.delete({ where: { teamSeasonId_playerId: { teamSeasonId, playerId } } });
  await voidOffersWith(team.leagueSeasonId, [playerId]);
  return { ok: true, dropped: name };
}

/**
 * A trade, executed outright: players move both ways in one transaction. In the preview
 * the commissioner does this on the members' behalf; a propose/accept flow is what
 * member permissions bring. Both rosters must fit afterwards.
 */
export async function executeTrade(
  seasonId: string,
  side: { teamSeasonId: string; playerIds: string[] },
  other: { teamSeasonId: string; playerIds: string[] },
): Promise<ServiceResult<{ summary: string }>> {
  if (side.teamSeasonId === other.teamSeasonId) return { ok: false, error: "Pick two different teams." };
  if (side.playerIds.length === 0 && other.playerIds.length === 0) return { ok: false, error: "Pick at least one player to trade." };
  const [a, b] = await Promise.all([rosterRoom(side.teamSeasonId), rosterRoom(other.teamSeasonId)]);
  if (!a || !b) return { ok: false, error: "Team not found." };
  if (a.leagueSeasonId !== seasonId || b.leagueSeasonId !== seasonId) return { ok: false, error: "Both teams must be in this season." };
  if (a.leagueSeason.status !== "IN_SEASON" && a.leagueSeason.status !== "PLAYOFFS") return { ok: false, error: "Trades open once the season is under way." };
  const aIds = new Set(a.roster.map((r) => r.playerId));
  const bIds = new Set(b.roster.map((r) => r.playerId));
  if (side.playerIds.some((id) => !aIds.has(id)) || other.playerIds.some((id) => !bIds.has(id))) return { ok: false, error: "Every player in the trade must be on the team giving him up." };
  const aAfter = a.size - side.playerIds.length + other.playerIds.length;
  const bAfter = b.size - other.playerIds.length + side.playerIds.length;
  if (aAfter > a.max || bAfter > b.max) return { ok: false, error: `Rosters can hold ${a.max} — this trade leaves one side over.` };

  const names = new Map((await prisma.player.findMany({ where: { id: { in: [...side.playerIds, ...other.playerIds] } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  await prisma.$transaction([
    prisma.fantasyRosterEntry.deleteMany({ where: { OR: [{ teamSeasonId: side.teamSeasonId, playerId: { in: side.playerIds } }, { teamSeasonId: other.teamSeasonId, playerId: { in: other.playerIds } }] } }),
    prisma.fantasyRosterEntry.createMany({
      data: [
        ...other.playerIds.map((playerId) => ({ teamSeasonId: side.teamSeasonId, playerId, acquiredVia: "TRADE" as const })),
        ...side.playerIds.map((playerId) => ({ teamSeasonId: other.teamSeasonId, playerId, acquiredVia: "TRADE" as const })),
      ],
    }),
  ]);
  const list = (ids: string[]) => (ids.length ? ids.map((id) => names.get(id) ?? "?").join(", ") : "nothing");
  return { ok: true, summary: `${list(side.playerIds)} for ${list(other.playerIds)}` };
}

/**
 * Name (or clear) a season's championship MVP. The commissioner's call — there's no stat
 * line honest enough to compute it from yet — and only for a team that actually won, so
 * the award means what it says. The player has to have finished the season on that roster.
 */
/**
 * A team's season MVP — the player its manager thought carried them. Any team's season,
 * champion or not (DESIGN_NOTES §11); still a human pick from the final roster, never
 * computed from stats. Who may pick is the action's business (the team's own manager, or
 * the commissioner); this only checks the roster.
 */
export async function setSeasonMvp(teamSeasonId: string, playerId: string | null): Promise<ServiceResult> {
  const team = await prisma.fantasyTeamSeason.findUnique({
    where: { id: teamSeasonId },
    select: { roster: { select: { playerId: true } } },
  });
  if (!team) return { ok: false, error: "Team not found." };
  if (playerId !== null && !team.roster.some((r) => r.playerId === playerId)) {
    return { ok: false, error: "That player didn't finish the season on this roster." };
  }
  await prisma.fantasyTeamSeason.update({ where: { id: teamSeasonId }, data: { mvpPlayerId: playerId } });
  return { ok: true };
}

// ---------------------------------------------------------------------------------------
// Trade offers: one manager asks, the other answers
// ---------------------------------------------------------------------------------------

/**
 * A pending offer is only a request — the players in it can be dropped, picked up or traded
 * elsewhere in the meantime. Rather than let one sit there and fail on accept, any offer
 * naming a player who just moved is marked VOID and drops out of the inbox.
 */
async function voidOffersWith(leagueSeasonId: string, playerIds: string[]): Promise<void> {
  if (playerIds.length === 0) return;
  await prisma.fantasyTradeOffer.updateMany({
    where: { leagueSeasonId, status: "PENDING", players: { some: { playerId: { in: playerIds } } } },
    data: { status: "VOID", resolvedAt: new Date() },
  });
}

/** What one side of an offer gives up. */
export type TradeSide = { teamSeasonId: string; playerIds: string[] };

/**
 * Send an offer. Everything is checked here so the other manager is never shown a deal that
 * can't happen — and checked again on accept, because rosters move in between.
 */
export async function proposeTrade(
  seasonId: string,
  from: TradeSide,
  to: TradeSide,
  opts: { proposedById: string; message?: string | null },
): Promise<ServiceResult<{ offerId: string }>> {
  const problem = await tradeProblem(seasonId, from, to);
  if (problem) return { ok: false, error: problem };
  const wanted = [...from.playerIds, ...to.playerIds].sort();
  const pending = await prisma.fantasyTradeOffer.findMany({
    where: { leagueSeasonId: seasonId, status: "PENDING", fromTeamSeasonId: from.teamSeasonId, toTeamSeasonId: to.teamSeasonId },
    select: { players: { select: { playerId: true } } },
  });
  const same = pending.some((o) => o.players.length === wanted.length && o.players.map((p) => p.playerId).sort().every((id, i) => id === wanted[i]));
  if (same) return { ok: false, error: "You've already sent that exact offer — it's still waiting." };

  const offer = await prisma.fantasyTradeOffer.create({
    data: {
      leagueSeasonId: seasonId,
      fromTeamSeasonId: from.teamSeasonId,
      toTeamSeasonId: to.teamSeasonId,
      proposedById: opts.proposedById,
      message: opts.message?.trim() || null,
      players: {
        create: [
          ...from.playerIds.map((playerId) => ({ playerId, fromTeamSeasonId: from.teamSeasonId })),
          ...to.playerIds.map((playerId) => ({ playerId, fromTeamSeasonId: to.teamSeasonId })),
        ],
      },
    },
    select: { id: true },
  });
  return { ok: true, offerId: offer.id };
}

/** Accept, turn down, or take back an offer. Accepting is the only one that moves players. */
export async function respondToTrade(offerId: string, decision: "ACCEPT" | "REJECT" | "WITHDRAW"): Promise<ServiceResult<{ summary: string }>> {
  const offer = await prisma.fantasyTradeOffer.findUnique({
    where: { id: offerId },
    select: {
      id: true,
      status: true,
      leagueSeasonId: true,
      fromTeamSeasonId: true,
      toTeamSeasonId: true,
      players: { select: { playerId: true, fromTeamSeasonId: true } },
    },
  });
  if (!offer) return { ok: false, error: "That offer is gone." };
  if (offer.status !== "PENDING") return { ok: false, error: "That offer has already been answered." };
  const side = (teamSeasonId: string) => ({ teamSeasonId, playerIds: offer.players.filter((p) => p.fromTeamSeasonId === teamSeasonId).map((p) => p.playerId) });

  if (decision !== "ACCEPT") {
    await prisma.fantasyTradeOffer.update({
      where: { id: offerId },
      data: { status: decision === "REJECT" ? "REJECTED" : "WITHDRAWN", resolvedAt: new Date() },
    });
    return { ok: true, summary: decision === "REJECT" ? "Offer turned down." : "Offer withdrawn." };
  }

  const result = await executeTrade(offer.leagueSeasonId, side(offer.fromTeamSeasonId), side(offer.toTeamSeasonId));
  if (!result.ok) return result;
  await prisma.fantasyTradeOffer.update({ where: { id: offerId }, data: { status: "ACCEPTED", resolvedAt: new Date() } });
  // Everyone in this deal is off the table for every other offer on the board.
  await voidOffersWith(offer.leagueSeasonId, offer.players.map((p) => p.playerId));
  return result;
}

/** Why a deal can't be made, or null when it's good. The same rules executeTrade enforces. */
async function tradeProblem(seasonId: string, from: TradeSide, to: TradeSide): Promise<string | null> {
  if (from.teamSeasonId === to.teamSeasonId) return "Pick a different team to trade with.";
  if (from.playerIds.length === 0 && to.playerIds.length === 0) return "Pick at least one player to trade.";
  const [a, b] = await Promise.all([rosterRoom(from.teamSeasonId), rosterRoom(to.teamSeasonId)]);
  if (!a || !b) return "Team not found.";
  if (a.leagueSeasonId !== seasonId || b.leagueSeasonId !== seasonId) return "Both teams must be in this season.";
  if (a.leagueSeason.status !== "IN_SEASON" && a.leagueSeason.status !== "PLAYOFFS") return "Trades open once the season is under way.";
  const aIds = new Set(a.roster.map((r) => r.playerId));
  const bIds = new Set(b.roster.map((r) => r.playerId));
  if (from.playerIds.some((id) => !aIds.has(id)) || to.playerIds.some((id) => !bIds.has(id))) return "Every player in the trade must be on the team giving him up.";
  const aAfter = a.size - from.playerIds.length + to.playerIds.length;
  const bAfter = b.size - to.playerIds.length + from.playerIds.length;
  if (aAfter > a.max || bAfter > b.max) return `Rosters can hold ${a.max} — this trade leaves one side over.`;
  return null;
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
      openJoin: true,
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
  target: { email: string } | { usernameKey: string },
): Promise<ServiceResult<{ label: string }>> {
  let userId: string | null = null;
  let email: string | null = null;
  let label: string;
  if ("usernameKey" in target) {
    const user = await prisma.user.findUnique({ where: { usernameKey: target.usernameKey }, select: { id: true, username: true } });
    if (!user) return { ok: false, error: "No account with that name. Invite them by email instead." };
    userId = user.id;
    label = user.username;
  } else {
    const user = await prisma.user.findUnique({ where: { email: target.email }, select: { id: true, username: true } });
    userId = user?.id ?? null;
    email = user ? null : target.email;
    label = user?.username ?? target.email;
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

// ---------------------------------------------------------------------------------------
// History brought from another platform
// ---------------------------------------------------------------------------------------

/**
 * Create or replace a hand-entered past season: one FantasyTeamSeason per row, nothing
 * else (no draft, rosters or matchups). Replacing means the commissioner can come back
 * and fill in more later. A season the league actually played here can't be overwritten.
 */
export async function importSeason(
  leagueId: string,
  year: number,
  importedFrom: string | null,
  rows: ImportedTeamRow[],
): Promise<ServiceResult<{ seasonId: string }>> {
  const league = await prisma.fantasyLeague.findUnique({
    where: { id: leagueId },
    select: { teams: { select: { id: true } }, seasons: { where: { year }, select: { id: true, imported: true } } },
  });
  if (!league) return { ok: false, error: "League not found." };
  const existing = league.seasons[0];
  if (existing && !existing.imported) return { ok: false, error: `${year} was played here — its history is already on record.` };
  const problem = validateImportedSeason(year, rows, { currentYear: seasonYearFor(), leagueTeamIds: league.teams.map((t) => t.id) });
  if (problem) return { ok: false, error: problem };
  const clean = normalizeImportedRows(rows);
  const data = clean.map((r) => ({
    teamId: r.teamId,
    name: r.name,
    wins: r.wins,
    losses: r.losses,
    ties: r.ties,
    pointsFor: r.pointsFor,
    pointsAgainst: r.pointsAgainst,
    finalRank: r.finalRank,
    madePlayoffs: r.madePlayoffs,
    isChampion: r.isChampion,
  }));

  if (existing) {
    await prisma.$transaction([
      prisma.fantasyTeamSeason.deleteMany({ where: { leagueSeasonId: existing.id } }),
      prisma.fantasyLeagueSeason.update({ where: { id: existing.id }, data: { importedFrom, teamSeasons: { create: data } } }),
    ]);
    return { ok: true, seasonId: existing.id };
  }
  const season = await prisma.fantasyLeagueSeason.create({
    data: { leagueId, year, status: "COMPLETE", imported: true, importedFrom, teamSeasons: { create: data } },
    select: { id: true },
  });
  return { ok: true, seasonId: season.id };
}

/** Remove a hand-entered season. Played seasons can't be deleted this way. */
export async function deleteImportedSeason(seasonId: string): Promise<ServiceResult> {
  const season = await prisma.fantasyLeagueSeason.findUnique({ where: { id: seasonId }, select: { imported: true } });
  if (!season) return { ok: false, error: "Season not found." };
  if (!season.imported) return { ok: false, error: "Only imported seasons can be removed." };
  await prisma.fantasyLeagueSeason.delete({ where: { id: seasonId } });
  return { ok: true };
}

// ---------------------------------------------------------------------------------------
// Franchise ownership (commissioner tools)
// ---------------------------------------------------------------------------------------

/**
 * Hand a franchise to a member (or take it back with null). One team per person per
 * league; the unique index on (leagueId, ownerId) backs that up. Used for claiming your
 * own team as commissioner, seating a member who never used the invite link, and freeing
 * a team whose owner left.
 */
export async function setFranchiseOwner(teamId: string, ownerId: string | null): Promise<ServiceResult<{ team: string; owner: string | null }>> {
  const team = await prisma.fantasyTeam.findUnique({ where: { id: teamId }, select: { id: true, name: true, leagueId: true, ownerId: true } });
  if (!team) return { ok: false, error: "Franchise not found." };
  if (ownerId === team.ownerId) return { ok: true, team: team.name, owner: null };
  let ownerName: string | null = null;
  if (ownerId) {
    const owner = await prisma.user.findUnique({ where: { id: ownerId }, select: { username: true, bannedAt: true } });
    if (!owner || owner.bannedAt) return { ok: false, error: "That account can't own a team." };
    const elsewhere = await prisma.fantasyTeam.findFirst({ where: { leagueId: team.leagueId, ownerId }, select: { name: true } });
    if (elsewhere) return { ok: false, error: `${owner.username} already owns ${elsewhere.name} in this league.` };
    ownerName = owner.username;
  }
  await prisma.fantasyTeam.update({ where: { id: teamId }, data: { ownerId } });
  if (ownerId) {
    // A pending invite to the new owner is now moot.
    await prisma.fantasyInvite.updateMany({ where: { leagueId: team.leagueId, userId: ownerId, acceptedAt: null }, data: { acceptedAt: new Date() } });
  }
  return { ok: true, team: team.name, owner: ownerName };
}
