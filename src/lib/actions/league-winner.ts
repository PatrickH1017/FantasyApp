"use server";

// League Winner: users make a pick; the admin runs the season. Every check is here.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import {
  advanceBracketRound,
  cancelBracket,
  crownWrites,
  startBracket,
} from "@/lib/bracket";
import {
  BRACKET_SIZES,
  DEFAULT_BRACKET_SIZE,
  DEFAULT_ROUND_DAYS,
  bracketRoundOpen,
  isLeagueWinnerEligible,
  predictionsOpen,
  seasonYearFor,
} from "@/lib/league-winner";
import { isAdmin } from "@/lib/permissions";
import { firstIssueMessage } from "@/lib/validation";

export type LeagueWinnerResult = { ok: true } | { ok: false; error: string };

const PAGE = "/league-winner";

// ---------------------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------------------

export async function setLeagueWinnerPick(playerId: string): Promise<LeagueWinnerResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to make a pick." };

  const season = await prisma.season.findFirst({ orderBy: { year: "desc" } });
  if (!season || !predictionsOpen(season)) {
    return { ok: false, error: "Predictions are closed for this season." };
  }

  const player = await prisma.player.findUnique({
    where: { id: playerId },
    select: { id: true, name: true, preseasonRank: true, leagueWinnerEligible: true },
  });
  if (!player) return { ok: false, error: "Player not found." };
  if (!isLeagueWinnerEligible(player, season.minRank)) {
    return { ok: false, error: `${player.name} isn't eligible — he was a top-${season.minRank} pick.` };
  }

  await prisma.leagueWinnerPick.upsert({
    where: { seasonYear_userId: { seasonYear: season.year, userId: user.id } },
    create: { seasonYear: season.year, userId: user.id, playerId },
    update: { playerId },
  });
  revalidatePath(PAGE);
  revalidatePath("/");
  return { ok: true };
}

export async function clearLeagueWinnerPick(): Promise<LeagueWinnerResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in first." };
  const season = await prisma.season.findFirst({ orderBy: { year: "desc" } });
  if (!season || !predictionsOpen(season)) {
    return { ok: false, error: "Predictions are closed for this season." };
  }
  await prisma.leagueWinnerPick.deleteMany({ where: { seasonYear: season.year, userId: user.id } });
  revalidatePath(PAGE);
  return { ok: true };
}

/** Vote in one bracket match. One vote per user per match; changeable until the round closes. */
export async function voteBracketMatch(matchId: string, playerId: string): Promise<LeagueWinnerResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to vote." };

  const match = await prisma.bracketMatch.findUnique({
    where: { id: matchId },
    select: {
      round: true,
      homePlayerId: true,
      awayPlayerId: true,
      season: { select: { status: true, bracketRound: true, bracketRoundClosesAt: true } },
    },
  });
  if (!match) return { ok: false, error: "Match not found." };
  if (!bracketRoundOpen(match.season) || match.round !== match.season.bracketRound) {
    return { ok: false, error: "Voting for this round has closed." };
  }
  if (playerId !== match.homePlayerId && playerId !== match.awayPlayerId) {
    return { ok: false, error: "That player isn't in this match." };
  }

  await prisma.bracketVote.upsert({
    where: { matchId_userId: { matchId, userId: user.id } },
    create: { matchId, userId: user.id, playerId },
    update: { playerId },
  });
  revalidatePath(PAGE);
  return { ok: true };
}

// ---------------------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------------------

const openSeasonSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
  predictionsCloseAt: z.coerce.date(),
  minRank: z.coerce.number().int().min(1).max(500),
});

export type AdminFormState = { error?: string; success?: string };

/**
 * Opens predictions for a season and snapshots every player's current Sleeper rank as
 * their "preseason" rank — that snapshot is what eligibility is judged against.
 */
export async function openSeason(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const user = await getCurrentUser();
  if (!isAdmin(user)) return { error: "Only the admin can open a season." };

  const parsed = openSeasonSchema.safeParse({
    year: formData.get("year") ?? seasonYearFor(),
    predictionsCloseAt: formData.get("predictionsCloseAt"),
    minRank: formData.get("minRank") ?? 60,
  });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  const { year, predictionsCloseAt, minRank } = parsed.data;
  if (predictionsCloseAt.getTime() <= Date.now()) return { error: "The close date needs to be in the future." };

  const existing = await prisma.season.findUnique({ where: { year } });
  if (existing) return { error: `The ${year} season already exists.` };

  await prisma.$transaction([
    prisma.$executeRaw`UPDATE "Player" SET "preseasonRank" = "searchRank", "leagueWinnerEligible" = NULL`,
    prisma.season.create({ data: { year, predictionsCloseAt, minRank } }),
  ]);
  revalidatePath(PAGE);
  revalidatePath("/");
  return { success: `${year} season opened. Predictions close ${predictionsCloseAt.toUTCString()}.` };
}

const closeAtSchema = z.coerce.date();

/** Lock picks now, or (with a date) reopen/extend them. */
export async function setPredictionsState(
  action: "close" | "reopen",
  closeAt?: string,
): Promise<LeagueWinnerResult> {
  const user = await getCurrentUser();
  if (!isAdmin(user)) return { ok: false, error: "Only the admin can do that." };
  const season = await prisma.season.findFirst({ orderBy: { year: "desc" } });
  if (!season) return { ok: false, error: "No season yet." };
  if (season.status === "COMPLETE") return { ok: false, error: "That season is already complete." };

  if (action === "close") {
    await prisma.season.update({ where: { year: season.year }, data: { status: "LOCKED" } });
  } else {
    const parsed = closeAtSchema.safeParse(closeAt);
    if (!parsed.success || parsed.data.getTime() <= Date.now()) {
      return { ok: false, error: "Pick a close date in the future." };
    }
    await prisma.season.update({
      where: { year: season.year },
      data: { status: "PREDICTIONS", predictionsCloseAt: parsed.data },
    });
  }
  revalidatePath(PAGE);
  revalidatePath("/");
  return { ok: true };
}

/**
 * Skips (or overrides) the bracket: crowns the League Winner directly and awards the badge
 * to everyone who picked them. Normally the bracket final does this by itself.
 */
export async function declareLeagueWinner(playerId: string): Promise<LeagueWinnerResult> {
  const user = await getCurrentUser();
  if (!isAdmin(user)) return { ok: false, error: "Only the admin can crown a winner." };
  const season = await prisma.season.findFirst({ orderBy: { year: "desc" } });
  if (!season) return { ok: false, error: "No season yet." };
  if (season.status === "COMPLETE") return { ok: false, error: "This season already has a winner." };

  const player = await prisma.player.findUnique({ where: { id: playerId }, select: { id: true } });
  if (!player) return { ok: false, error: "Player not found." };

  await prisma.$transaction(await crownWrites(season.year, playerId));
  revalidatePath(PAGE);
  revalidatePath("/");
  return { ok: true };
}

// ---------------------------------------------------------------------------------------
// Admin · bracket
// ---------------------------------------------------------------------------------------

const startBracketSchema = z.object({
  maxSize: z.coerce
    .number()
    .int()
    .refine((n): n is (typeof BRACKET_SIZES)[number] => (BRACKET_SIZES as readonly number[]).includes(n), {
      message: "Bracket size must be 4, 8 or 16.",
    }),
  roundDays: z.coerce.number().int().min(1).max(14),
});

/** Seeds the most-picked players into a bracket and opens round 1. */
export async function startLeagueWinnerBracket(
  _prev: AdminFormState,
  formData: FormData,
): Promise<AdminFormState> {
  const user = await getCurrentUser();
  if (!isAdmin(user)) return { error: "Only the admin can start the bracket." };
  const season = await prisma.season.findFirst({ orderBy: { year: "desc" }, select: { year: true } });
  if (!season) return { error: "No season yet." };

  const parsed = startBracketSchema.safeParse({
    maxSize: formData.get("maxSize") ?? DEFAULT_BRACKET_SIZE,
    roundDays: formData.get("roundDays") ?? DEFAULT_ROUND_DAYS,
  });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };

  const result = await startBracket(season.year, parsed.data);
  if (!result.ok) return { error: result.error };
  revalidatePath(PAGE);
  revalidatePath("/");
  return { success: `Bracket started with ${result.size} players. Round 1 is open for ${parsed.data.roundDays} days.` };
}

/** Tally the current round now instead of waiting for its clock. */
export async function advanceLeagueWinnerBracket(): Promise<LeagueWinnerResult> {
  const user = await getCurrentUser();
  if (!isAdmin(user)) return { ok: false, error: "Only the admin can do that." };
  const season = await prisma.season.findFirst({ orderBy: { year: "desc" }, select: { year: true } });
  if (!season) return { ok: false, error: "No season yet." };
  const result = await advanceBracketRound(season.year);
  if (!result.ok) return result;
  revalidatePath(PAGE);
  revalidatePath("/");
  return { ok: true };
}

/** Give the current round more (or less) time. */
export async function setBracketRoundClose(closeAt: string): Promise<LeagueWinnerResult> {
  const user = await getCurrentUser();
  if (!isAdmin(user)) return { ok: false, error: "Only the admin can do that." };
  const parsed = closeAtSchema.safeParse(closeAt);
  if (!parsed.success || parsed.data.getTime() <= Date.now()) {
    return { ok: false, error: "Pick a close date in the future." };
  }
  const season = await prisma.season.findFirst({ orderBy: { year: "desc" } });
  if (!season || season.status !== "BRACKET") return { ok: false, error: "The bracket isn't running." };
  await prisma.season.update({ where: { year: season.year }, data: { bracketRoundClosesAt: parsed.data } });
  revalidatePath(PAGE);
  revalidatePath("/");
  return { ok: true };
}

/** Throw the bracket away and go back to locked picks (all bracket votes are lost). */
export async function cancelLeagueWinnerBracket(): Promise<LeagueWinnerResult> {
  const user = await getCurrentUser();
  if (!isAdmin(user)) return { ok: false, error: "Only the admin can do that." };
  const season = await prisma.season.findFirst({ orderBy: { year: "desc" }, select: { year: true } });
  if (!season) return { ok: false, error: "No season yet." };
  const result = await cancelBracket(season.year);
  if (!result.ok) return result;
  revalidatePath(PAGE);
  revalidatePath("/");
  return { ok: true };
}

/** Admin override of one player's eligibility: true, false, or null (back to the rule). */
export async function setLeagueWinnerEligibility(
  playerId: string,
  eligible: boolean | null,
): Promise<LeagueWinnerResult> {
  const user = await getCurrentUser();
  if (!isAdmin(user)) return { ok: false, error: "Only the admin can do that." };
  await prisma.player.update({ where: { id: playerId }, data: { leagueWinnerEligible: eligible } });
  revalidatePath(PAGE);
  revalidatePath(`/players/${playerId}`);
  return { ok: true };
}
