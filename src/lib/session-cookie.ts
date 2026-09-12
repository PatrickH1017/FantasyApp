// The session cookie's name and attributes, in a module with no database imports so the
// proxy (which renews the cookie on every visit) and auth.ts (which issues it) agree.
import { env } from "@/lib/env";

export const SESSION_COOKIE = "lw_session";

/** Browsers cap cookie lifetime at 400 days (Chrome since 2022) — anything longer is silently clamped. */
const MAX_COOKIE_DAYS = 400;

export function sessionExpiry(now: Date = new Date()): Date {
  const days = Math.min(env.sessionDays, MAX_COOKIE_DAYS);
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}

export function sessionCookieOptions(expires: Date) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.isProduction,
    path: "/",
    expires,
  };
}

/**
 * "View as" — an admin browsing as a moderator or plain user, or a moderator as a user.
 * The cookie only ever *lowers* the effective role (auth.ts enforces that), so it can't be
 * abused; it's for seeing the site the way other people do. Session-length, not httpOnly
 * (nothing secret in it).
 */
export const VIEW_AS_COOKIE = "lw_view_as";
/** Fantasy: a commissioner (or admin) browsing a league as a plain manager. Value "manager". */
export const FANTASY_VIEW_COOKIE = "lw_fantasy_view";
