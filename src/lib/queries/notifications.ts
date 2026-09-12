// Read side for the in-app inbox and the alert-settings panels.
import "server-only";

import { cache } from "react";
import { prisma } from "@/lib/prisma";
import type { RuleType } from "@/lib/notifications/rules";
import { rulePlayerKey } from "@/lib/notifications/rules";

/** Request-cached: the header and the mobile tab bar both ask, one query answers. */
export const countUnreadNotifications = cache(async (userId: string): Promise<number> => {
  return prisma.notification.count({ where: { userId, readAt: null } });
});

export type NotificationView = {
  id: string;
  type: RuleType;
  title: string;
  body: string | null;
  url: string;
  readAt: Date | null;
  createdAt: Date;
  player: { id: string; name: string; photoUrl: string | null } | null;
};

export async function listNotifications(userId: string, limit = 50): Promise<NotificationView[]> {
  return prisma.notification.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      id: true,
      type: true,
      title: true,
      body: true,
      url: true,
      readAt: true,
      createdAt: true,
      player: { select: { id: true, name: true, photoUrl: true } },
    },
  });
}

export type RuleView = { type: RuleType; threshold: number | null };

/** The user's rules for one player, or their whole-team rules when playerId is null. */
export async function listNotificationRules(userId: string, playerId: string | null): Promise<RuleView[]> {
  return prisma.notificationRule.findMany({
    where: { userId, playerKey: rulePlayerKey(playerId) },
    select: { type: true, threshold: true },
  });
}
