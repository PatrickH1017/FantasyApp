// Notification rule kinds — labels and defaults shared by the settings UI and the
// dispatcher. Client-safe (no database imports).

export type RuleType = "NEW_THREAD" | "INJURY_UPDATE" | "TRENDING" | "COMMENTS_OVER" | "SCORE_OVER";

/**
 * Everything a Notification row can be: the configurable rule kinds, plus MENTION, which
 * isn't a rule anyone sets — being @-mentioned notifies you regardless (DESIGN_NOTES §11).
 */
export type NotificationType = RuleType | "MENTION";

export type RuleKind = {
  type: RuleType;
  label: string;
  description: string;
  /** Present when the rule takes a number ("over N …"). */
  threshold?: { label: string; default: number };
};

export const RULE_KINDS: RuleKind[] = [
  {
    type: "INJURY_UPDATE",
    label: "Injury updates",
    description: "A designation is added, changed, or cleared.",
  },
  {
    type: "TRENDING",
    label: "Trending on Sleeper",
    description: "Shows up on the most-added list (once a day at most).",
  },
  {
    type: "NEW_THREAD",
    label: "Every new thread",
    description: "Anything posted — by people or the news bot. Can be noisy.",
  },
  {
    type: "COMMENTS_OVER",
    label: "A thread blows up",
    description: "A thread passes this many comments.",
    threshold: { label: "comments", default: 25 },
  },
  {
    type: "SCORE_OVER",
    label: "A thread gets popular",
    description: "A thread passes this many net upvotes.",
    threshold: { label: "upvotes", default: 10 },
  },
];

export const RULE_TYPES = RULE_KINDS.map((k) => k.type) as [RuleType, ...RuleType[]];

export function ruleKind(type: RuleType): RuleKind {
  return RULE_KINDS.find((k) => k.type === type)!;
}

/** Key used in the unique constraint: the player id, or "team" for all-my-players rules. Stored data — the
 * word stayed when the feature was renamed "your players" (DESIGN_NOTES §11); renaming it would be a migration. */
export function rulePlayerKey(playerId: string | null): string {
  return playerId ?? "team";
}
