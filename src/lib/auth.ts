// Session-based identity for both clients. The website carries the session token in an
// HTTP-only cookie; the mobile app sends the same kind of token as `Authorization: Bearer`.
// Everything else in the app only ever calls getCurrentUser() / requireUser(), so how
// someone signs in (src/lib/services/accounts.ts + the auth actions / API routes) can
// change without touching pages, forms, or other actions.
import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { parseBearer } from "@/lib/bearer";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { SESSION_COOKIE, VIEW_AS_COOKIE, sessionCookieOptions, sessionExpiry } from "@/lib/session-cookie";
import type { User, UserRole } from "@/generated/prisma/client";
import { canViewAs, isRole, type Role } from "@/lib/permissions";
import { bylineBadges } from "@/lib/badges";

export { SESSION_COOKIE };

/** What UI components get to know about the signed-in user. */
export type SessionUser = Pick<User, "id" | "username" | "email" | "avatarUrl" | "emailVerifiedAt"> & {
  /** False only for accounts created before email/password sign-in existed. */
  hasPassword: boolean;
  /** The role everything checks. Lowered by "view as" (see viewAsRole) — never raised. */
  role: Role;
  /** The role the account really has, so the "view as" switch can always offer the way back. */
  actualRole: Role;
  /** What rides along with the name in a byline — identity marks plus the chosen award (bylineBadges). */
  badges: { badge: string; label: string }[];
};

/**
 * Effective role: accounts whose email is in ADMIN_EMAIL (one or more, comma-separated)
 * are admins — by construction, never stored; otherwise whatever is stored (USER,
 * TRUSTED or MODERATOR). The address has to be *confirmed*: sign-up stores an email before
 * anyone has proved they own it, and an email change un-confirms it, so without this an
 * unclaimed admin address would be a free admin account for whoever registered it first.
 */
export function resolveRole(user: { email: string | null; emailVerifiedAt: Date | null; role: UserRole }): Role {
  if (user.email && user.emailVerifiedAt && env.adminEmails.includes(user.email)) return "ADMIN";
  return user.role;
}

export class UnauthorizedError extends Error {
  constructor() {
    super("You need to sign in to do that.");
    this.name = "UnauthorizedError";
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * The session token presented by this request: a bearer token (the mobile app, /api/v1)
 * wins over the cookie (the website). Both are the same random token hashed into the
 * same `Session` table, so one identity model serves both clients.
 */
async function requestToken(): Promise<string | null> {
  const bearer = parseBearer((await headers()).get("authorization"));
  if (bearer) return bearer;
  return (await cookies()).get(SESSION_COOKIE)?.value ?? null;
}

/**
 * The signed-in user for the current request, or null. Wrapped in React `cache` so
 * layouts, pages and actions in the same request share one database lookup.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = await requestToken();
  if (!token) return null;

  const tokenHash = hashToken(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: {
      expiresAt: true,
      user: {
        select: {
          id: true,
          username: true,
          email: true,
          emailVerifiedAt: true,
          avatarUrl: true,
          passwordHash: true,
          role: true,
          bannedAt: true,
          displayBadge: true,
          badges: { select: { badge: true, label: true } },
        },
      },
    },
  });
  if (!session || session.expiresAt.getTime() < Date.now()) return null;
  // A suspended account reads like a visitor: no writes, no identity.
  if (session.user.bannedAt) return null;

  // Sliding expiry, database half: the proxy renews the cookie on every visit; here the
  // row is pushed out once it's past the halfway point so an active user never expires.
  const halfLife = (env.sessionDays * 24 * 60 * 60 * 1000) / 2;
  if (session.expiresAt.getTime() - Date.now() < halfLife) {
    await prisma.session.update({
      where: { tokenHash },
      data: { expiresAt: sessionExpiry() },
    });
  }

  const actualRole = resolveRole(session.user);
  return {
    id: session.user.id,
    username: session.user.username,
    email: session.user.email,
    emailVerifiedAt: session.user.emailVerifiedAt,
    avatarUrl: session.user.avatarUrl,
    hasPassword: session.user.passwordHash !== null,
    role: await viewAsRole(actualRole),
    actualRole,
    badges: bylineBadges(session.user.badges, session.user.displayBadge),
  };
});

/**
 * "View as": the lw_view_as cookie names a role to browse the site as. It can only lower
 * the real role (an admin as a moderator or user, a moderator as a user) — anything else
 * is ignored — so it's a preview tool, never an escalation. Bearer-token (app) requests
 * carry no cookie and are unaffected.
 */
async function viewAsRole(actual: Role): Promise<Role> {
  const wanted = (await cookies()).get(VIEW_AS_COOKIE)?.value;
  return isRole(wanted) && canViewAs(actual, wanted) ? wanted : actual;
}

/** The same shape getCurrentUser() returns, for a user we already know (e.g. right after sign-in). */
export async function loadSessionUser(userId: string): Promise<SessionUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
          id: true,
          username: true,
          email: true,
          emailVerifiedAt: true,
          avatarUrl: true,
          passwordHash: true,
          role: true,
          bannedAt: true,
          displayBadge: true,
          badges: { select: { badge: true, label: true } },
        },
  });
  if (!user || user.bannedAt) return null;
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    emailVerifiedAt: user.emailVerifiedAt,
    avatarUrl: user.avatarUrl,
    hasPassword: user.passwordHash !== null,
    role: resolveRole(user),
    actualRole: resolveRole(user),
    badges: bylineBadges(user.badges, user.displayBadge),
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

/**
 * Creates a session row and returns the raw token — the one and only time it exists in
 * plain text. The mobile app stores it and sends it as `Authorization: Bearer`.
 */
export async function issueToken(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = sessionExpiry();
  await prisma.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt },
  });
  return { token, expiresAt };
}

/** Deletes the session behind a token. No-op if it's already gone. */
export async function revokeToken(token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

/** Creates a session row and sets the cookie. Only callable from a Server Action or Route Handler. */
export async function createSession(userId: string): Promise<void> {
  const { token, expiresAt } = await issueToken(userId);
  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
}

/**
 * Signs out every other device — every session of the account except the one this
 * request rides on. A changed password should end sessions the old password opened.
 */
export async function revokeOtherSessions(userId: string): Promise<void> {
  const token = await requestToken();
  await prisma.session.deleteMany({ where: { userId, ...(token ? { NOT: { tokenHash: hashToken(token) } } : {}) } });
}

/** Housekeeping for the cron jobs: expired sessions and spent or expired one-time links. */
export async function pruneExpiredAuth(): Promise<{ sessions: number; resets: number; verifications: number }> {
  const now = new Date();
  const spent = { OR: [{ expiresAt: { lte: now } }, { usedAt: { not: null } }] };
  const [sessions, resets, verifications] = await Promise.all([
    prisma.session.deleteMany({ where: { expiresAt: { lte: now } } }),
    prisma.passwordReset.deleteMany({ where: spent }),
    prisma.emailVerification.deleteMany({ where: spent }),
  ]);
  return { sessions: sessions.count, resets: resets.count, verifications: verifications.count };
}

/** Deletes the current session row (if any) and clears the cookie. */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await revokeToken(token);
  store.delete(VIEW_AS_COOKIE);
  store.delete(SESSION_COOKIE);
}
