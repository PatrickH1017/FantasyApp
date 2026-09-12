// Single place that reads process.env, so every knob the app has is listed here with its
// default. Everything is optional except DATABASE_URL; see .env.example for descriptions.

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) ? n : fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (raw === undefined || raw === "") return fallback;
  return raw === "1" || raw === "true" || raw === "yes";
}

export const env = {
  isProduction: process.env.NODE_ENV === "production",

  /** Shared secret Vercel Cron sends as `Authorization: Bearer <secret>`. */
  cronSecret: process.env.CRON_SECRET ?? "",

  /** How many skill-position players (by Sleeper search rank) show on the homepage. */
  trackedPlayerLimit: int("TRACKED_PLAYER_LIMIT", 100),

  /**
   * How deep the stored player list goes (by Sleeper search rank). Players between the
   * tracked limit and this are the fantasy draft pool: stored, draftable, but not on the
   * homepage and never seeded. 12 teams × 16 rounds needs 192; 400 leaves headroom.
   */
  draftPoolLimit: int("DRAFT_POOL_LIMIT", 500),

  /** Post a pinned "season discussion" thread for every newly tracked player. */
  seedIntroThreads: bool("SEED_INTRO_THREADS", true),

  /** Pull ESPN headlines into player pages (unofficial endpoint — can be switched off). */
  seedEspnNews: bool("SEED_ESPN_NEWS", true),

  /** Max players a single ESPN article is posted under (avoids 20-player roundups). */
  espnMaxPlayersPerArticle: int("ESPN_MAX_PLAYERS_PER_ARTICLE", 3),

  /** How many top "most added" Sleeper players get a daily trending thread. */
  trendingSeedCount: int("TRENDING_SEED_COUNT", 5),

  /** Session cookie lifetime in days. */
  sessionDays: int("SESSION_DAYS", 365),

  /** The one admin account: whoever signs in with this email (lower-cased). */
  /** Admin accounts: a comma-separated list of emails (lower-cased). The first is the owner; all get the ADMIN role. */
  adminEmails: (process.env.ADMIN_EMAIL ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),

  /** Public origin used in emailed links, e.g. https://leaguewinner.app. Derived from the request when unset. */
  appUrl: process.env.APP_URL ?? "",
  /** Absolute origin for sitemap/robots/Open Graph: APP_URL in production, localhost otherwise. */
  baseUrl: (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, ""),

  /** Outbound email (password resets). Unset in dev = emails print to the terminal. */
  resendApiKey: process.env.RESEND_API_KEY ?? "",
  /** SportsDataIO key for real weekly stats (a trial key works but returns scrambled numbers). Empty = simulated stats only. */
  sportsDataIoKey: process.env.SPORTSDATAIO_API_KEY ?? "",
  emailFrom: process.env.EMAIL_FROM ?? "",

  /** How long a password-reset link stays valid. */
  passwordResetMinutes: int("PASSWORD_RESET_MINUTES", 60),
} as const;
