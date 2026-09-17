"use server";

// Fantasy league hosting — admin-only while it's a preview (Decision §9). When leagues go
// public these checks become "commissioner of this league" / "member of this league";
// the service calls underneath don't change.

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ContentFlagKind } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { recordFlag } from "@/lib/moderation/flags";
import { BLOCKED_MESSAGE, screenText } from "@/lib/moderation/language";
import { joinRoute, resolveInvitee, visibilityLabel } from "@/lib/fantasy/membership";
import { isTeamColor, isTeamLogo } from "@/lib/fantasy/logo";
import { isScoringPreset, rulesToRows, SCORING_PRESETS } from "@/lib/fantasy/scoring";
import { isLineupSlot, type Assignment } from "@/lib/fantasy/lineup";
import {
  addFreeAgent,
  deleteImportedSeason,
  importSeason,
  advancePlayoffs,
  autoDraft,
  dropPlayer,
  executeTrade,
  getJoinContext,
  invite,
  joinLeague,
  makePick,
  openSeason,
  pauseDraft,
  proposeTrade,
  respondToTrade,
  resumeDraft,
  saveLineup,
  scoreWeek,
  setFranchiseOwner,
  setSeasonMvp,
  setAutoPilot,
  setMatchupScore,
  startDraft,
  startPlayoffs,
} from "@/lib/fantasy/service";
import { seasonYearFor } from "@/lib/league-winner";
import { importWeekStats } from "@/lib/stats/import";
import { managerViewOn } from "@/lib/fantasy/viewer";
import { isAdmin } from "@/lib/permissions";
import { firstIssueMessage } from "@/lib/validation";

export type FantasyResult = { ok: true } | { ok: false; error: string };
export type FantasyFormState = { error?: string; success?: string };

// Two gates, both still behind "is an admin" for the preview:
// - requireCommissioner: league-running actions. Refused in manager view, so the toggle is
//   an honest preview of what a member can do.
// - requireTeamActor: things a member does with their own team (their pick, their lineup,
//   their pickups). In manager view you must own the team; in commissioner view any team.
const MANAGER_VIEW_ERROR = "You're in manager view — switch back to commissioner view for that.";

async function requireAdmin(): Promise<{ id: string } | null> {
  const user = await getCurrentUser();
  return isAdmin(user) ? user : null;
}

async function requireCommissioner(): Promise<{ id: string } | null> {
  const user = await requireAdmin();
  if (!user) return null;
  return (await managerViewOn()) ? null : user;
}

async function requireTeamActor(teamSeasonId: string): Promise<{ id: string } | null> {
  const user = await requireAdmin();
  if (!user) return null;
  if (!(await managerViewOn())) return user;
  const team = await prisma.fantasyTeamSeason.findUnique({ where: { id: teamSeasonId }, select: { team: { select: { ownerId: true } } } });
  return team?.team.ownerId === user.id ? user : null;
}

const notCommissioner = (): { ok: false; error: string } => ({ ok: false, error: MANAGER_VIEW_ERROR });
const notCommissionerForm = (): { error: string } => ({ error: MANAGER_VIEW_ERROR });

/** A checkbox ("on") or a Public/Private select ("true"). Anything else is false. */
function flag(formData: FormData, name: string): boolean {
  const v = formData.get(name);
  return v === "on" || v === "true";
}

function refresh(leagueId?: string, year?: number) {
  revalidatePath("/fantasy");
  if (leagueId) revalidatePath(`/fantasy/${leagueId}`);
  if (leagueId && year) revalidatePath(`/fantasy/${leagueId}/${year}`, "layout");
}

// ---------------------------------------------------------------------------------------
// League setup
// ---------------------------------------------------------------------------------------

const createLeagueSchema = z.object({
  name: z.string().trim().min(2, "Give the league a name.").max(60, "Keep the name under 60 characters."),
  preset: z.string().refine(isScoringPreset, "Pick a scoring preset."),
  isPublic: z.boolean(),
  openJoin: z.boolean(),
  maxTeams: z.coerce.number().int().min(2).max(12),
  regularSeasonWeeks: z.coerce.number().int().min(4).max(17),
  playoffTeams: z.coerce.number().int().refine((n) => [4, 6, 8].includes(n), "Playoffs are 4, 6 or 8 teams."),
  playoffWeeks: z.coerce.number().int().min(1).max(4),
  qbSlots: z.coerce.number().int().min(0).max(3),
  rbSlots: z.coerce.number().int().min(0).max(4),
  wrSlots: z.coerce.number().int().min(0).max(4),
  teSlots: z.coerce.number().int().min(0).max(3),
  flexSlots: z.coerce.number().int().min(0).max(3),
  benchSlots: z.coerce.number().int().min(0).max(10),
  kSlots: z.coerce.number().int().min(0).max(2),
  defSlots: z.coerce.number().int().min(0).max(2),
  irSlots: z.coerce.number().int().min(0).max(3),
});

export async function createLeague(_prev: FantasyFormState, formData: FormData): Promise<FantasyFormState> {
  const user = await requireCommissioner();
  if (!user) return notCommissionerForm();
  const parsed = createLeagueSchema.safeParse({
    ...Object.fromEntries(formData.entries()),
    isPublic: flag(formData, "isPublic"),
    openJoin: flag(formData, "openJoin"),
  });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  const { preset, ...league } = parsed.data;

  // League and franchise names are read by everyone in the league, so they go through the
  // same screen as a post. Only staff can reach these today; that changes next season.
  const nameScreen = screenText(league.name);
  if (nameScreen.action === "block") {
    await recordFlag({ kind: ContentFlagKind.FANTASY, screening: nameScreen, text: league.name, authorId: user.id })
      .catch((err) => console.error("[fantasy] flag failed", err));
    return { error: BLOCKED_MESSAGE };
  }

  await prisma.fantasyLeague.create({
    data: {
      ...league,
      commissionerId: user.id,
      inviteCode: randomBytes(6).toString("base64url"),
      scoringRules: { create: rulesToRows(SCORING_PRESETS[preset].rules) },
    },
  });
  refresh();
  return { success: `${league.name} created.` };
}

export async function deleteLeague(leagueId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  await prisma.fantasyLeague.delete({ where: { id: leagueId } });
  refresh();
  return { ok: true };
}

const franchiseSchema = z.object({ name: z.string().trim().min(1, "Name the franchise.").max(40) });

export async function addFranchise(leagueId: string, _prev: FantasyFormState, formData: FormData): Promise<FantasyFormState> {
  if (!(await requireCommissioner())) return notCommissionerForm();
  const parsed = franchiseSchema.safeParse({ name: formData.get("name") });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  const nameScreen = screenText(parsed.data.name);
  if (nameScreen.action === "block") {
    await recordFlag({ kind: ContentFlagKind.FANTASY, screening: nameScreen, text: parsed.data.name, authorId: null, path: `/fantasy/${leagueId}` })
      .catch((err) => console.error("[fantasy] flag failed", err));
    return { error: BLOCKED_MESSAGE };
  }
  await prisma.fantasyTeam.create({ data: { leagueId, name: parsed.data.name } });
  refresh(leagueId);
  return { success: `${parsed.data.name} added.` };
}

export async function removeFranchise(teamId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const team = await prisma.fantasyTeam.findUnique({ where: { id: teamId }, select: { leagueId: true, _count: { select: { seasons: true } } } });
  if (!team) return { ok: false, error: "Franchise not found." };
  if (team._count.seasons > 0) return { ok: false, error: "That franchise has played a season — its history stays." };
  await prisma.fantasyTeam.delete({ where: { id: teamId } });
  refresh(team.leagueId);
  return { ok: true };
}

// ---------------------------------------------------------------------------------------
// Season lifecycle
// ---------------------------------------------------------------------------------------

export async function openLeagueSeason(leagueId: string, year?: number): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await openSeason(leagueId, year ?? seasonYearFor());
  if (!result.ok) return result;
  refresh(leagueId, year ?? seasonYearFor());
  return { ok: true };
}

export async function beginDraft(leagueId: string, year: number, seasonId: string, pickClockSeconds?: number): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await startDraft(seasonId, { pickClockSeconds });
  refresh(leagueId, year);
  return result;
}

export async function draftNext(leagueId: string, year: number, seasonId: string, count: number): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await autoDraft(seasonId, Math.min(Math.max(1, count), 500));
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

// ---------------------------------------------------------------------------------------
// Draft room. Who may pick for a team: its owner, the commissioner, the admin — see
// canRunTeam(). The admin gate stays in front of all of it for the preview.
// ---------------------------------------------------------------------------------------

export async function draftPick(leagueId: string, year: number, seasonId: string, teamSeasonId: string, playerId: string): Promise<FantasyResult> {
  const user = await requireTeamActor(teamSeasonId);
  if (!user) return { ok: false, error: "That's not your team." };
  const result = await makePick(seasonId, teamSeasonId, playerId);
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

export async function pauseLiveDraft(leagueId: string, year: number, seasonId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await pauseDraft(seasonId);
  refresh(leagueId, year);
  return result;
}

export async function resumeLiveDraft(leagueId: string, year: number, seasonId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await resumeDraft(seasonId);
  refresh(leagueId, year);
  return result;
}

export async function toggleAutoPilot(leagueId: string, year: number, teamSeasonId: string, on: boolean): Promise<FantasyResult> {
  if (!(await requireTeamActor(teamSeasonId))) return { ok: false, error: "That's not your team." };
  const result = await setAutoPilot(teamSeasonId, on);
  refresh(leagueId, year);
  return result;
}

// ---------------------------------------------------------------------------------------
// Lineups and roster moves
// ---------------------------------------------------------------------------------------

const assignmentSchema = z.array(z.object({ playerId: z.string().min(1), slot: z.string().refine(isLineupSlot, "Unknown slot.") })).max(40);

export async function saveTeamLineup(leagueId: string, year: number, teamSeasonId: string, week: number, assignments: Assignment[]): Promise<FantasyResult> {
  if (!(await requireTeamActor(teamSeasonId))) return { ok: false, error: "That's not your team." };
  const parsed = assignmentSchema.safeParse(assignments);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };
  const result = await saveLineup(teamSeasonId, Math.trunc(week), parsed.data as Assignment[]);
  refresh(leagueId, year);
  return result;
}

export async function pickUpFreeAgent(leagueId: string, year: number, teamSeasonId: string, playerId: string, dropPlayerId: string | null): Promise<FantasyResult> {
  if (!(await requireTeamActor(teamSeasonId))) return { ok: false, error: "That's not your team." };
  const result = await addFreeAgent(teamSeasonId, playerId, dropPlayerId);
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

export async function releasePlayer(leagueId: string, year: number, teamSeasonId: string, playerId: string): Promise<FantasyResult> {
  if (!(await requireTeamActor(teamSeasonId))) return { ok: false, error: "That's not your team." };
  const result = await dropPlayer(teamSeasonId, playerId);
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

const tradeSchema = z.object({
  teamA: z.string().min(1),
  teamB: z.string().min(1),
  giveA: z.array(z.string().min(1)).max(10),
  giveB: z.array(z.string().min(1)).max(10),
});

export async function makeTrade(leagueId: string, year: number, seasonId: string, input: z.input<typeof tradeSchema>): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const parsed = tradeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };
  const { teamA, teamB, giveA, giveB } = parsed.data;
  const result = await executeTrade(seasonId, { teamSeasonId: teamA, playerIds: giveA }, { teamSeasonId: teamB, playerIds: giveB });
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

const offerSchema = z.object({
  toTeamSeasonId: z.string().min(1),
  give: z.array(z.string().min(1)).max(10),
  get: z.array(z.string().min(1)).max(10),
  message: z.string().max(300).optional(),
});

/** Propose a trade to another manager. Nothing moves until they accept. */
export async function sendTradeOffer(
  leagueId: string,
  year: number,
  seasonId: string,
  fromTeamSeasonId: string,
  input: z.input<typeof offerSchema>,
): Promise<FantasyResult> {
  const user = await requireTeamActor(fromTeamSeasonId);
  if (!user) return { ok: false, error: "That's not your team." };
  const parsed = offerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };
  const { toTeamSeasonId, give, get, message } = parsed.data;
  const result = await proposeTrade(
    seasonId,
    { teamSeasonId: fromTeamSeasonId, playerIds: give },
    { teamSeasonId: toTeamSeasonId, playerIds: get },
    { proposedById: user.id, message },
  );
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

/** Answer an offer: the team it was sent to accepts or turns it down; the sender withdraws. */
export async function answerTradeOffer(leagueId: string, year: number, offerId: string, decision: "ACCEPT" | "REJECT" | "WITHDRAW"): Promise<FantasyResult> {
  const offer = await prisma.fantasyTradeOffer.findUnique({ where: { id: offerId }, select: { fromTeamSeasonId: true, toTeamSeasonId: true } });
  if (!offer) return { ok: false, error: "That offer is gone." };
  // Only the side that can act on it: the receiver answers, the sender takes it back.
  const actingFor = decision === "WITHDRAW" ? offer.fromTeamSeasonId : offer.toTeamSeasonId;
  if (!(await requireTeamActor(actingFor))) return { ok: false, error: decision === "WITHDRAW" ? "That offer isn't yours to withdraw." : "That offer was sent to another team." };
  const result = await respondToTrade(offerId, decision);
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

/**
 * Name a team's season MVP (or clear it). The team's own manager picks — `requireTeamActor`,
 * the same gate as lineups and pickups — which in commissioner view also lets whoever runs
 * the league set any team's (the override, kept on purpose; DESIGN_NOTES §11).
 */
export async function nameSeasonMvp(leagueId: string, year: number, teamSeasonId: string, playerId: string | null): Promise<FantasyResult> {
  if (!(await requireTeamActor(teamSeasonId))) return { ok: false, error: "Only this team's manager can name its MVP." };
  const result = await setSeasonMvp(teamSeasonId, playerId);
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

const scoreSchema = z.object({ homeScore: z.coerce.number().min(0).max(500), awayScore: z.coerce.number().min(0).max(500) });

export async function enterScore(leagueId: string, year: number, matchupId: string, _prev: FantasyFormState, formData: FormData): Promise<FantasyFormState> {
  if (!(await requireCommissioner())) return notCommissionerForm();
  const parsed = scoreSchema.safeParse({ homeScore: formData.get("homeScore"), awayScore: formData.get("awayScore") });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  const result = await setMatchupScore(matchupId, parsed.data.homeScore, parsed.data.awayScore);
  refresh(leagueId, year);
  return result.ok ? { success: "Saved." } : { error: result.error };
}

export async function simulateWeekScores(leagueId: string, year: number, seasonId: string, week: number): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await scoreWeek(seasonId, week);
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

export async function beginPlayoffs(leagueId: string, year: number, seasonId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await startPlayoffs(seasonId);
  refresh(leagueId, year);
  return result;
}

export async function advancePlayoffRound(leagueId: string, year: number, seasonId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await advancePlayoffs(seasonId);
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

// ---------------------------------------------------------------------------------------
// Membership
// ---------------------------------------------------------------------------------------

const visibilitySchema = z.object({
  isPublic: z.boolean(),
  openJoin: z.boolean(),
  maxTeams: z.coerce.number().int().min(2).max(12),
});

/** Who can see the league, who can join it, and how many teams it will take. */
export async function setLeagueVisibility(leagueId: string, _prev: FantasyFormState, formData: FormData): Promise<FantasyFormState> {
  if (!(await requireCommissioner())) return notCommissionerForm();
  const parsed = visibilitySchema.safeParse({
    isPublic: flag(formData, "isPublic"),
    openJoin: flag(formData, "openJoin"),
    maxTeams: formData.get("maxTeams"),
  });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  const teamCount = await prisma.fantasyTeam.count({ where: { leagueId } });
  if (parsed.data.maxTeams < teamCount) return { error: `The league already has ${teamCount} franchises.` };
  await prisma.fantasyLeague.update({ where: { id: leagueId }, data: parsed.data });
  refresh(leagueId);
  // Visibility decides the Open-leagues tab and the homepage Top matches tab too.
  revalidatePath("/fantasy/join");
  revalidatePath("/");
  return { success: `Saved — ${visibilityLabel(parsed.data)}.` };
}

/** Invite by display name or email. */
export async function inviteMember(leagueId: string, _prev: FantasyFormState, formData: FormData): Promise<FantasyFormState> {
  const user = await requireCommissioner();
  if (!user) return notCommissionerForm();
  const target = resolveInvitee(String(formData.get("who") ?? ""));
  if (!target) return { error: "Enter a username or an email address." };
  const result = await invite(leagueId, user.id, target);
  if (!result.ok) return { error: result.error };
  refresh(leagueId);
  return { success: `Invited ${result.label}.` };
}

export async function revokeInvite(inviteId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const inv = await prisma.fantasyInvite.findUnique({ where: { id: inviteId }, select: { leagueId: true } });
  if (!inv) return { ok: false, error: "Invite not found." };
  await prisma.fantasyInvite.delete({ where: { id: inviteId } });
  refresh(inv.leagueId);
  return { ok: true };
}

/** New invite link; old links stop working. */
export async function regenerateInviteCode(leagueId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  await prisma.fantasyLeague.update({ where: { id: leagueId }, data: { inviteCode: randomBytes(6).toString("base64url") } });
  refresh(leagueId);
  return { ok: true };
}

const joinSchema = z.union([
  z.object({ teamId: z.string().min(1) }),
  z.object({ teamName: z.string().trim().min(1, "Name your team.").max(40) }),
]);

/**
 * Join as the current user: claim a franchise or create one. Allowed via a public league
 * with room, a targeted invite, or a matching invite code — the same rules the join page
 * uses to decide what to show. (Admin-gated like the rest of the preview for now.)
 */
export async function joinFantasyLeague(
  leagueId: string,
  code: string | null,
  choice: { teamId: string } | { teamName: string },
): Promise<FantasyResult> {
  const user = await requireAdmin();
  if (!user) return { ok: false, error: "Admin only." };
  const parsed = joinSchema.safeParse(choice);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };

  const viewer = { id: user.id, email: (await getCurrentUser())?.email ?? null };
  const ctx = await getJoinContext(leagueId, viewer);
  if (!ctx) return { ok: false, error: "League not found." };
  const route = joinRoute({
    isMember: ctx.isMember,
    openJoin: ctx.league.openJoin,
    capacity: ctx.capacity,
    invited: ctx.invited,
    codeMatches: code !== null && code === ctx.league.inviteCode,
  });
  if (route === "member") return { ok: false, error: "You're already in this league." };
  if (route === null) return { ok: false, error: "This league isn't open to you — ask the commissioner for an invite." };

  const result = await joinLeague(leagueId, viewer, parsed.data);
  if (!result.ok) return result;
  refresh(leagueId);
  revalidatePath("/fantasy/join");
  return { ok: true };
}

// ---------------------------------------------------------------------------------------
// Top matches: upvotes (any signed-in user; public leagues only)
// ---------------------------------------------------------------------------------------

export type MatchupVoteResult = { ok: true; upvotes: number; viewerUpvoted: boolean } | { ok: false; error: string };

/** Toggle an upvote on a public league's game. Like thread votes: same click again removes it. */
export async function toggleMatchupUpvote(matchupId: string): Promise<MatchupVoteResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to upvote." };
  const matchup = await prisma.fantasyMatchup.findUnique({
    where: { id: matchupId },
    select: { homeScore: true, leagueSeason: { select: { league: { select: { isPublic: true } } } } },
  });
  if (!matchup || !matchup.leagueSeason.league.isPublic || matchup.homeScore === null) {
    return { ok: false, error: "That game isn't open for votes." };
  }
  const key = { matchupId_userId: { matchupId, userId: user.id } };
  const existing = await prisma.fantasyMatchupVote.findUnique({ where: key, select: { userId: true } });
  if (existing) await prisma.fantasyMatchupVote.delete({ where: key });
  else await prisma.fantasyMatchupVote.create({ data: { matchupId, userId: user.id } });
  const upvotes = await prisma.fantasyMatchupVote.count({ where: { matchupId } });
  revalidatePath("/");
  return { ok: true, upvotes, viewerUpvoted: !existing };
}

// ---------------------------------------------------------------------------------------
// History from another platform (commissioner enters past seasons by hand)
// ---------------------------------------------------------------------------------------

const optionalInt = z.number().int().nullable();
const optionalNum = z.number().nullable();
const importedRowSchema = z.object({
  teamId: z.string().min(1),
  name: z.string().trim().min(1, "Every team needs a name.").max(40),
  wins: optionalInt,
  losses: optionalInt,
  ties: optionalInt,
  pointsFor: optionalNum,
  pointsAgainst: optionalNum,
  finalRank: optionalInt,
  madePlayoffs: z.boolean().nullable(),
  isChampion: z.boolean(),
});
const importSchema = z.object({
  year: z.number().int(),
  importedFrom: z.string().trim().max(40).nullable(),
  rows: z.array(importedRowSchema).min(2, "A season needs at least two teams.").max(20),
});

export async function importPastSeason(leagueId: string, input: z.input<typeof importSchema>): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };
  const { year, importedFrom, rows } = parsed.data;
  const result = await importSeason(leagueId, year, importedFrom || null, rows);
  if (!result.ok) return result;
  refresh(leagueId, year);
  return { ok: true };
}

export async function removeImportedSeason(leagueId: string, seasonId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await deleteImportedSeason(seasonId);
  refresh(leagueId);
  return result;
}

// ---------------------------------------------------------------------------------------
// Franchise ownership
// ---------------------------------------------------------------------------------------

/** Take an unclaimed franchise yourself (the commissioner's own team, typically). */
export async function claimFranchise(leagueId: string, teamId: string): Promise<FantasyResult> {
  const user = await requireCommissioner();
  if (!user) return notCommissioner();
  const team = await prisma.fantasyTeam.findUnique({ where: { id: teamId }, select: { ownerId: true } });
  if (!team) return { ok: false, error: "Franchise not found." };
  if (team.ownerId) return { ok: false, error: "Someone already owns that franchise." };
  const result = await setFranchiseOwner(teamId, user.id);
  refresh(leagueId);
  revalidatePath(`/fantasy/${leagueId}`, "layout");
  return result.ok ? { ok: true } : result;
}

/** Seat a member on a franchise by display name or email. */
export async function assignFranchise(leagueId: string, teamId: string, _prev: FantasyFormState, formData: FormData): Promise<FantasyFormState> {
  if (!(await requireCommissioner())) return notCommissionerForm();
  const target = resolveInvitee(String(formData.get("who") ?? ""));
  if (!target) return { error: "Enter a username or email." };
  const owner = await prisma.user.findUnique({ where: "usernameKey" in target ? { usernameKey: target.usernameKey } : { email: target.email }, select: { id: true } });
  if (!owner) return { error: "No account with that name or email — they need to sign up first (or invite them from Settings)." };
  const result = await setFranchiseOwner(teamId, owner.id);
  refresh(leagueId);
  revalidatePath(`/fantasy/${leagueId}`, "layout");
  return result.ok ? { success: `${result.team} is now ${result.owner}'s.` } : { error: result.error };
}

/** Free a franchise whose owner left; it goes back to unclaimed. */
export async function releaseFranchise(leagueId: string, teamId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await setFranchiseOwner(teamId, null);
  refresh(leagueId);
  revalidatePath(`/fantasy/${leagueId}`, "layout");
  return result.ok ? { ok: true } : result;
}

// ---------------------------------------------------------------------------------------
// Stats feed
// ---------------------------------------------------------------------------------------

export type PullStatsResult = { ok: true; message: string } | { ok: false; error: string };

/** Fetch an NFL week from the stats feed into PlayerWeekStat, ahead of scoring it. */
export async function pullWeekStats(leagueId: string, year: number, week: number): Promise<PullStatsResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const result = await importWeekStats(year, Math.trunc(week));
  if (!result.ok) return result;
  refresh(leagueId, year);
  const coverage = result.gamesOver < result.games ? ` ${result.gamesOver} of ${result.games} games had finished — pull again after the week ends.` : "";
  const trial = result.scrambled ? " Trial key: the numbers are scrambled, so these rows count as simulated." : "";
  return { ok: true, message: `Pulled ${result.players} player lines and ${result.defenses} defenses for week ${result.week}.${coverage}${trial}` };
}

/** A franchise's badge: emoji + colour from the sets in logo.ts. The owner or the commissioner. */
export async function setTeamBadge(leagueId: string, year: number, teamId: string, logo: string, logoColor: string): Promise<FantasyResult> {
  const user = await requireAdmin();
  if (!user) return { ok: false, error: "Admin only." };
  if (!isTeamLogo(logo) || !isTeamColor(logoColor)) return { ok: false, error: "Pick one of the badges." };
  const team = await prisma.fantasyTeam.findUnique({ where: { id: teamId }, select: { ownerId: true, league: { select: { commissionerId: true } } } });
  if (!team) return { ok: false, error: "Franchise not found." };
  // requireAdmin() already proved the admin role; here we only care about manager view.
  const commissioner = !(await managerViewOn());
  if (!commissioner && team.ownerId !== user.id) return { ok: false, error: "That's not your team." };
  await prisma.fantasyTeam.update({ where: { id: teamId }, data: { logo, logoColor } });
  refresh(leagueId, year);
  return { ok: true };
}

// ---------------------------------------------------------------------------------------
// League polls (DESIGN_NOTES §11): the commissioner asks, the members vote
// ---------------------------------------------------------------------------------------

const leaguePollSchema = z.object({
  question: z.string().trim().min(3, "Ask a real question.").max(200, "Keep the question to 200 characters."),
  options: z.array(z.string().trim().min(1).max(60)).min(2, "Give at least two options.").max(6, "Six options at most."),
});

/** Open a poll for the league. Commissioner view only, like every other league-running action. */
export async function createLeaguePoll(leagueId: string, input: { question: unknown; options: unknown }): Promise<FantasyResult> {
  const user = await requireCommissioner();
  if (!user) return notCommissioner();
  const parsed = leaguePollSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };
  const league = await prisma.fantasyLeague.findUnique({ where: { id: leagueId }, select: { id: true } });
  if (!league) return { ok: false, error: "League not found." };
  const screening = screenText(`${parsed.data.question} ${parsed.data.options.join(" ")}`);
  if (screening.action === "block") return { ok: false, error: BLOCKED_MESSAGE };
  await prisma.leaguePoll.create({
    data: { leagueId, question: parsed.data.question, createdById: user.id, options: { create: parsed.data.options.map((label, order) => ({ label, order })) } },
  });
  refresh(leagueId);
  return { ok: true };
}

/** Close a poll (results stay). Commissioner view only. */
export async function closeLeaguePoll(pollId: string): Promise<FantasyResult> {
  if (!(await requireCommissioner())) return notCommissioner();
  const poll = await prisma.leaguePoll.findUnique({ where: { id: pollId }, select: { leagueId: true, closedAt: true } });
  if (!poll) return { ok: false, error: "That poll is gone." };
  if (!poll.closedAt) await prisma.leaguePoll.update({ where: { id: pollId }, data: { closedAt: new Date() } });
  refresh(poll.leagueId);
  return { ok: true };
}

/**
 * Vote on a league poll, or change your vote. Members only — someone who owns a team in
 * the league, or its commissioner (staff included). A visitor reading the demo can't.
 */
export async function voteLeaguePoll(pollId: string, optionId: string): Promise<FantasyResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to vote." };
  const option = await prisma.leaguePollOption.findFirst({
    where: { id: optionId, pollId },
    select: { poll: { select: { closedAt: true, league: { select: { id: true, commissionerId: true, teams: { where: { ownerId: user.id }, select: { id: true } } } } } } },
  });
  if (!option) return { ok: false, error: "That option isn't on this poll." };
  if (option.poll.closedAt) return { ok: false, error: "This poll is closed." };
  const member = isAdmin(user) || option.poll.league.commissionerId === user.id || option.poll.league.teams.length > 0;
  if (!member) return { ok: false, error: "Only league members can vote." };
  await prisma.leaguePollVote.upsert({ where: { pollId_userId: { pollId, userId: user.id } }, create: { pollId, optionId, userId: user.id }, update: { optionId } });
  refresh(option.poll.league.id);
  return { ok: true };
}
