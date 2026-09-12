"use server";

// Fantasy league hosting — admin-only while it's a preview (Decision §9). When leagues go
// public these checks become "commissioner of this league" / "member of this league";
// the service calls underneath don't change.

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { isScoringPreset, rulesToRows, SCORING_PRESETS } from "@/lib/fantasy/scoring";
import {
  advancePlayoffs,
  autoDraft,
  openSeason,
  setMatchupScore,
  simulateWeek,
  startDraft,
  startPlayoffs,
} from "@/lib/fantasy/service";
import { seasonYearFor } from "@/lib/league-winner";
import { isAdmin } from "@/lib/permissions";
import { firstIssueMessage } from "@/lib/validation";

export type FantasyResult = { ok: true } | { ok: false; error: string };
export type FantasyFormState = { error?: string; success?: string };

async function requireAdmin(): Promise<{ id: string } | null> {
  const user = await getCurrentUser();
  return isAdmin(user) ? user : null;
}

function refresh(leagueId?: string, year?: number) {
  revalidatePath("/fantasy");
  if (leagueId) revalidatePath(`/fantasy/${leagueId}`);
  if (leagueId && year) revalidatePath(`/fantasy/${leagueId}/${year}`);
}

// ---------------------------------------------------------------------------------------
// League setup
// ---------------------------------------------------------------------------------------

const createLeagueSchema = z.object({
  name: z.string().trim().min(2, "Give the league a name.").max(60, "Keep the name under 60 characters."),
  preset: z.string().refine(isScoringPreset, "Pick a scoring preset."),
  regularSeasonWeeks: z.coerce.number().int().min(4).max(17),
  playoffTeams: z.coerce.number().int().refine((n) => [4, 6, 8].includes(n), "Playoffs are 4, 6 or 8 teams."),
  playoffWeeks: z.coerce.number().int().min(1).max(4),
  qbSlots: z.coerce.number().int().min(0).max(3),
  rbSlots: z.coerce.number().int().min(0).max(4),
  wrSlots: z.coerce.number().int().min(0).max(4),
  teSlots: z.coerce.number().int().min(0).max(3),
  flexSlots: z.coerce.number().int().min(0).max(3),
  benchSlots: z.coerce.number().int().min(0).max(10),
  irSlots: z.coerce.number().int().min(0).max(3),
});

export async function createLeague(_prev: FantasyFormState, formData: FormData): Promise<FantasyFormState> {
  const user = await requireAdmin();
  if (!user) return { error: "Admin only." };
  const parsed = createLeagueSchema.safeParse(Object.fromEntries(formData.entries()));
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  const { preset, ...league } = parsed.data;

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
  if (!(await requireAdmin())) return { ok: false, error: "Admin only." };
  await prisma.fantasyLeague.delete({ where: { id: leagueId } });
  refresh();
  return { ok: true };
}

const franchiseSchema = z.object({ name: z.string().trim().min(1, "Name the franchise.").max(40) });

export async function addFranchise(leagueId: string, _prev: FantasyFormState, formData: FormData): Promise<FantasyFormState> {
  if (!(await requireAdmin())) return { error: "Admin only." };
  const parsed = franchiseSchema.safeParse({ name: formData.get("name") });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  await prisma.fantasyTeam.create({ data: { leagueId, name: parsed.data.name } });
  refresh(leagueId);
  return { success: `${parsed.data.name} added.` };
}

export async function removeFranchise(teamId: string): Promise<FantasyResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Admin only." };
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
  if (!(await requireAdmin())) return { ok: false, error: "Admin only." };
  const result = await openSeason(leagueId, year ?? seasonYearFor());
  if (!result.ok) return result;
  refresh(leagueId, year ?? seasonYearFor());
  return { ok: true };
}

export async function beginDraft(leagueId: string, year: number, seasonId: string): Promise<FantasyResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Admin only." };
  const result = await startDraft(seasonId);
  refresh(leagueId, year);
  return result;
}

export async function draftNext(leagueId: string, year: number, seasonId: string, count: number): Promise<FantasyResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Admin only." };
  const result = await autoDraft(seasonId, Math.min(Math.max(1, count), 500));
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

const scoreSchema = z.object({ homeScore: z.coerce.number().min(0).max(500), awayScore: z.coerce.number().min(0).max(500) });

export async function enterScore(leagueId: string, year: number, matchupId: string, _prev: FantasyFormState, formData: FormData): Promise<FantasyFormState> {
  if (!(await requireAdmin())) return { error: "Admin only." };
  const parsed = scoreSchema.safeParse({ homeScore: formData.get("homeScore"), awayScore: formData.get("awayScore") });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  const result = await setMatchupScore(matchupId, parsed.data.homeScore, parsed.data.awayScore);
  refresh(leagueId, year);
  return result.ok ? { success: "Saved." } : { error: result.error };
}

export async function simulateWeekScores(leagueId: string, year: number, seasonId: string, week: number): Promise<FantasyResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Admin only." };
  const result = await simulateWeek(seasonId, week);
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}

export async function beginPlayoffs(leagueId: string, year: number, seasonId: string): Promise<FantasyResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Admin only." };
  const result = await startPlayoffs(seasonId);
  refresh(leagueId, year);
  return result;
}

export async function advancePlayoffRound(leagueId: string, year: number, seasonId: string): Promise<FantasyResult> {
  if (!(await requireAdmin())) return { ok: false, error: "Admin only." };
  const result = await advancePlayoffs(seasonId);
  refresh(leagueId, year);
  return result.ok ? { ok: true } : result;
}
