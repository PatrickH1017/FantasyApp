"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { RULE_TYPES, ruleKind, rulePlayerKey } from "@/lib/notifications/rules";
import { alertThresholdSchema, firstIssueMessage } from "@/lib/validation";

const setRuleSchema = z.object({
  playerId: z.string().min(1).nullable(),
  type: z.enum(RULE_TYPES),
  enabled: z.boolean(),
  threshold: alertThresholdSchema.optional(),
});

export type SetRuleInput = z.infer<typeof setRuleSchema>;
export type SetRuleResult =
  | { ok: true; enabled: boolean; threshold: number | null }
  | { ok: false; error: string };

/** Turn one alert on/off (or change its threshold) for a player or all of your players. */
export async function setNotificationRule(raw: SetRuleInput): Promise<SetRuleResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Sign in to set alerts." };

  const parsed = setRuleSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };
  const { playerId, type, enabled } = parsed.data;

  if (playerId) {
    const player = await prisma.player.findUnique({ where: { id: playerId }, select: { id: true } });
    if (!player) return { ok: false, error: "Player not found." };
  }

  const kind = ruleKind(type);
  const threshold = kind.threshold ? (parsed.data.threshold ?? kind.threshold.default) : null;
  const where = { userId_type_playerKey: { userId: user.id, type, playerKey: rulePlayerKey(playerId) } };

  if (!enabled) {
    await prisma.notificationRule.deleteMany({ where: { userId: user.id, type, playerKey: rulePlayerKey(playerId) } });
  } else {
    await prisma.notificationRule.upsert({
      where,
      create: { userId: user.id, playerId, playerKey: rulePlayerKey(playerId), type, threshold },
      update: { threshold },
    });
  }

  revalidatePath(playerId ? `/players/${playerId}` : `/u/${user.id}`);
  return { ok: true, enabled, threshold };
}

export async function markAllNotificationsRead(): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  await prisma.notification.updateMany({
    where: { userId: user.id, readAt: null },
    data: { readAt: new Date() },
  });
  revalidatePath("/notifications");
}
