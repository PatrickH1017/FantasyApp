// Turns events into Notification rows for every user whose rules match.
//
// Called from the write actions (new thread / comment / vote) and from the sync jobs
// (seeded threads), so it must not import `server-only`. Delivery beyond the in-app
// inbox — email, push — would be a consumer of the rows this writes, not a change here.
//
// Matching: a rule matches an event about player P when rule.playerId === P, or when the
// rule is a whole-team rule (playerId null) and P is on that user's roster right now.
// dedupeKey = "<type>:<threadId>:<userId>" so a user gets an event once no matter how
// many of their rules matched it.

import { prisma } from "@/lib/prisma";
import type { NotificationRuleType, Prisma } from "@/generated/prisma/client";
import type { RuleType } from "@/lib/notifications/rules";
import { plural } from "@/lib/format";
import { threadPath } from "@/lib/thread-path";

/** The thread select notifications need: id, title, primary player, and every tagged player. */
export const threadEventSelect = {
  id: true,
  kind: true,
  playerId: true,
  title: true,
  seedKey: true,
  authorId: true,
  players: { orderBy: { order: "asc" as const }, select: { player: { select: { id: true, name: true } } } },
} as const;

export type ThreadEvent = {
  id: string;
  /** Absent on seeded threads (they're always long-form). */
  kind?: "THREAD" | "MOMENT";
  playerId: string | null;
  title: string;
  seedKey: string | null;
  authorId: string | null;
  players: { player: { id: string; name: string } }[];
};

type Draft = Omit<Prisma.NotificationCreateManyInput, "userId" | "dedupeKey" | "type">;

async function matchingUserIds(
  type: NotificationRuleType,
  playerId: string,
  extra: Prisma.NotificationRuleWhereInput = {},
): Promise<string[]> {
  const rules = await prisma.notificationRule.findMany({
    where: {
      type,
      ...extra,
      OR: [{ playerId }, { playerId: null, user: { roster: { some: { playerId } } } }],
    },
    select: { userId: true },
  });
  return [...new Set(rules.map((r) => r.userId))];
}

async function deliver(type: RuleType, threadId: string, userIds: string[], draft: Draft): Promise<number> {
  if (userIds.length === 0) return 0;
  const res = await prisma.notification.createMany({
    data: userIds.map((userId) => ({
      ...draft,
      type,
      userId,
      dedupeKey: `${type}:${threadId}:${userId}`,
    })),
    skipDuplicates: true,
  });
  return res.count;
}

/** Everyone with a matching rule for any of the thread's players, once each. */
async function matchingUserIdsForThread(type: NotificationRuleType, t: ThreadEvent, extra: Prisma.NotificationRuleWhereInput = {}): Promise<string[]> {
  const lists = await Promise.all(t.players.map((p) => matchingUserIds(type, p.player.id, extra)));
  return [...new Set(lists.flat())];
}

/** "Josh Allen", "Josh Allen and Lamar Jackson", "Josh Allen, Lamar Jackson and 2 more". */
function namesOf(t: ThreadEvent): string {
  const names = t.players.map((p) => p.player.name);
  if (names.length <= 2) return names.join(" and ");
  return `${names[0]}, ${names[1]} and ${names.length - 2} more`;
}

/** New threads — user-posted or seeded. Fires NEW_THREAD, plus INJURY_UPDATE / TRENDING by seed kind. */
export async function notifyNewThreads(threads: ThreadEvent[]): Promise<number> {
  let sent = 0;
  for (const t of threads) {
    // A general post is about nobody, so nobody's rules match it.
    if (t.players.length === 0) continue;
    const base = { threadId: t.id, playerId: t.playerId, url: threadPath(t) };

    const kinds: RuleType[] = ["NEW_THREAD"];
    if (t.seedKey?.startsWith("injury:") || t.seedKey?.startsWith("injury-cleared:")) {
      kinds.push("INJURY_UPDATE");
    }
    if (t.seedKey?.startsWith("trending-add:")) kinds.push("TRENDING");

    for (const type of kinds) {
      let userIds = await matchingUserIdsForThread(type, t);
      // Don't tell people about their own posts.
      if (t.authorId) userIds = userIds.filter((id) => id !== t.authorId);
      const who = namesOf(t);
      const title =
        type === "INJURY_UPDATE"
          ? `Injury update: ${who}`
          : type === "TRENDING"
            ? `${who} is trending on Sleeper`
            : t.kind === "MOMENT"
              ? `New moment about ${who}`
              : `New thread about ${who}`;
      sent += await deliver(type, t.id, userIds, { ...base, title, body: t.title });
    }
  }
  return sent;
}

/** A thread crossed a comment or score threshold. Only rules with threshold <= value fire. */
export async function notifyThreadThreshold(
  thread: ThreadEvent,
  type: "COMMENTS_OVER" | "SCORE_OVER",
  value: number,
): Promise<number> {
  if (thread.players.length === 0) return 0;
  const userIds = await matchingUserIdsForThread(type, thread, { threshold: { lte: value } });
  const noun = type === "COMMENTS_OVER" ? "comment" : "upvote";
  return deliver(type, thread.id, userIds, {
    threadId: thread.id,
    playerId: thread.playerId,
    url: threadPath(thread),
    title: `${namesOf(thread)} thread is heating up`,
    body: `"${thread.title}" just passed ${plural(value, noun)}.`,
  });
}
