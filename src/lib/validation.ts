// Input schemas shared by Server Actions and (later) the JSON API / mobile client.
// Keep this file free of server-only imports so it can be reused on the client.
import { z } from "zod";

export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 24;
export const THREAD_TITLE_MAX = 140;
export const THREAD_BODY_MAX = 5000;
export const COMMENT_BODY_MAX = 2000;

export const displayNameSchema = z
  .string()
  .trim()
  .min(DISPLAY_NAME_MIN, `Name must be at least ${DISPLAY_NAME_MIN} characters.`)
  .max(DISPLAY_NAME_MAX, `Name must be ${DISPLAY_NAME_MAX} characters or fewer.`)
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9 _.\-']*$/,
    "Use letters, numbers, spaces, and _ . - ' only.",
  );

export const threadInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Title must be at least 3 characters.")
    .max(THREAD_TITLE_MAX, `Title must be ${THREAD_TITLE_MAX} characters or fewer.`),
  body: z
    .string()
    .trim()
    .max(THREAD_BODY_MAX, `Body must be ${THREAD_BODY_MAX} characters or fewer.`),
});
export type ThreadInput = z.infer<typeof threadInputSchema>;

export const commentInputSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Comment can't be empty.")
    .max(COMMENT_BODY_MAX, `Comment must be ${COMMENT_BODY_MAX} characters or fewer.`),
});
export type CommentInput = z.infer<typeof commentInputSchema>;

export const voteValueSchema = z.union([z.literal(1), z.literal(-1)]);
export type VoteValue = z.infer<typeof voteValueSchema>;

export const threadSortSchema = z.enum(["top", "recent"]).catch("top");
export type ThreadSort = z.infer<typeof threadSortSchema>;

/** Time window applied to the "Top" sort. */
export const topWindowSchema = z.enum(["day", "week", "all"]).catch("week");
export type TopWindow = z.infer<typeof topWindowSchema>;

/** Only allow same-site relative redirects (prevents open-redirect via ?next=). */
export function safeNextPath(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string") return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  return raw;
}

/** First human-readable message from a failed parse. */
export function firstIssueMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Invalid input.";
}
