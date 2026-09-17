// Input schemas shared by Server Actions and (later) the JSON API / mobile client.
// Keep this file free of server-only imports so it can be reused on the client.
import { z } from "zod";

export const USERNAME_MIN = 2;
export const USERNAME_MAX = 24;
/** The friendly name. Longer than a username because it never has to be typed or matched. */
export const DISPLAY_NAME_MAX = 32;
/** Posts one person can keep pinned to their profile. A short standing list, not an archive. */
export const MAX_PINNED_THREADS = 3;

export const THREAD_TITLE_MAX = 140;
export const THREAD_BODY_MAX = 5000;
export const COMMENT_BODY_MAX = 2000;
/** A Moment is a quick reaction, Twitter-shaped — DESIGN_NOTES §14. */
export const MOMENT_BODY_MAX = 280;

export const usernameSchema = z
  .string()
  .trim()
  .min(USERNAME_MIN, `Username must be at least ${USERNAME_MIN} characters.`)
  .max(USERNAME_MAX, `Username must be ${USERNAME_MAX} characters or fewer.`)
  .regex(
    /^[A-Za-z0-9][A-Za-z0-9 _.\-']*$/,
    "Use letters, numbers, spaces, and _ . - ' only.",
  );

/**
 * Canonical form of a username for uniqueness: lower-cased letters and digits only.
 * "Fantasy Mike", "FantasyMike" and "fantasy_mike" all collapse to "fantasymike", so a
 * name that has built a reputation can't be shadowed by a look-alike.
 */
export function toUsernameKey(username: string): string {
  return username.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export const PASSWORD_MIN = 8;

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "That email is too long.")
  .pipe(z.email("Enter a valid email address."));

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters.`)
  .max(200, "Password must be 200 characters or fewer.");

/**
 * An account is finished when it has an email, a password, and the email has been confirmed
 * by clicking the link. Anything less shows the "finish setting up" warning, because each
 * missing piece is a way to lose the account: no email, no way back in; no password, no way
 * to sign in elsewhere; an unconfirmed address, no proof the way back in reaches the owner.
 */
export function accountSetupGap(user: {
  email: string | null;
  hasPassword: boolean;
  emailVerifiedAt: Date | null;
}): "email" | "password" | "confirm" | null {
  if (!user.email) return "email";
  if (!user.hasPassword) return "password";
  if (!user.emailVerifiedAt) return "confirm";
  return null;
}

export const signUpSchema = z.object({
  username: usernameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
});

/** Profile → account settings. Everything optional; empty strings mean "leave as is". */
export const updateAccountSchema = z.object({
  email: z.union([z.literal(""), emailSchema]),
  newPassword: z.union([z.literal(""), passwordSchema]),
  currentPassword: z.string(),
});

/**
 * Profile → edit profile: your name, your picture and a line about you. The picture is a
 * link you paste (there's no upload pipeline yet); it has to be https so a profile can't
 * drag an insecure request onto the page, and the avatar falls back to initials if the
 * link is dead.
 */
export const BIO_MAX = 300;

/**
 * The friendly name shown on a profile. Deliberately loose next to a username: no
 * uniqueness, no character rules beyond a length cap, and empty is fine — an account with
 * no display name is simply known by its username.
 */
export const displayNameSchema = z.union([
  z.literal(""),
  z.string().trim().max(DISPLAY_NAME_MAX, `Keep your display name to ${DISPLAY_NAME_MAX} characters or fewer.`),
]);

/** A pasted picture link: https only, bounded length, or empty to clear. */
const imageLinkSchema = z.union([
  z.literal(""),
  z
    .string()
    .trim()
    .max(500, "That link is too long.")
    .refine((u) => /^https:\/\/\S+$/i.test(u), "Use an https:// link to an image."),
]);

export const updateProfileSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  avatarUrl: imageLinkSchema,
  bannerUrl: imageLinkSchema,
  /** Which part of the banner shows, 0–100 from the top. Anything odd falls back to the middle. */
  bannerFocus: z.coerce.number().int().min(0).max(100).catch(50),
  bio: z.union([z.literal(""), z.string().trim().max(BIO_MAX, `Keep your bio to ${BIO_MAX} characters or fewer.`)]),
});

/** Thresholds for "over N comments / upvotes" alerts. */
export const alertThresholdSchema = z.coerce
  .number()
  .int("Whole numbers only.")
  .min(1, "Threshold must be at least 1.")
  .max(100000, "That threshold is a bit ambitious.");

export const POLL_OPTIONS_MIN = 2;
export const POLL_OPTIONS_MAX = 5;
export const POLL_LABEL_MAX = 60;

/** A start/sit poll's options: a player each (usually) or free text, 2–5 of them, no repeats. */
export const pollInputSchema = z
  .object({
    options: z
      .array(
        z.object({
          playerId: z.string().trim().min(1).nullable().optional(),
          label: z.string().trim().min(1, "Every option needs a name.").max(POLL_LABEL_MAX, `Options must be ${POLL_LABEL_MAX} characters or fewer.`),
        }),
      )
      .min(POLL_OPTIONS_MIN, "A poll needs at least two options.")
      .max(POLL_OPTIONS_MAX, `A poll can have at most ${POLL_OPTIONS_MAX} options.`),
  })
  .refine((p) => new Set(p.options.map((o) => o.label.toLowerCase())).size === p.options.length, "Two options are the same.");
export type PollInput = z.infer<typeof pollInputSchema>;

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
  poll: pollInputSchema.nullable().optional(),
});
export type ThreadInput = z.infer<typeof threadInputSchema>;

/**
 * A Moment: body only (no title), optionally one inline GIF/image link and a Highlight tag.
 * The link is only checked for shape here; the allowlist (src/lib/media.ts) is applied by
 * the service, which is where the stored URL is decided.
 */
export const momentInputSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "Say something first.")
    .max(MOMENT_BODY_MAX, `Moments are ${MOMENT_BODY_MAX} characters or fewer.`),
  mediaUrl: z.union([z.literal(""), z.string().trim().max(500, "That link is too long.")]).optional(),
  isHighlight: z.boolean().optional(),
});
export type MomentInput = z.infer<typeof momentInputSchema>;

/**
 * Moments have no title in the UI, but Thread.title is what search, notifications and the
 * page <title> read — so a Moment carries the first line of its body there, clipped.
 */
export function momentTitle(body: string): string {
  const firstLine = body.trim().split(/\r?\n/)[0]?.trim() ?? "";
  if (firstLine.length <= 80) return firstLine || "Moment";
  return `${firstLine.slice(0, 77).trimEnd()}…`;
}

/** Which of the two homepage feeds is showing: long-form Threads or quick Moments. */
export const homeFeedSchema = z.enum(["threads", "moments"]).catch("threads");
export type HomeFeed = z.infer<typeof homeFeedSchema>;

/** Sort options for the Moments feed. "Following" is its own list, independent of the Threads one. */
export const homeMomentsTabSchema = z.enum(["recent", "top", "following"]).catch("recent");
export type HomeMomentsTab = z.infer<typeof homeMomentsTabSchema>;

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

/** Which list the homepage posts section shows: vote-ranked Top posts, or the News & Injury feed. */
export const homePostsTabSchema = z.enum(["top", "recent", "news", "matches", "following"]).catch("top");
export type HomePostsTab = z.infer<typeof homePostsTabSchema>;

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
