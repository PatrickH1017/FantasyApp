// Session-based identity. v1 uses "pick a display name" sign-in with no password or email
// (see DESIGN_NOTES.md → Decisions → Auth). Everything else in the app only ever calls
// getCurrentUser() / requireUser(), so swapping the sign-in method for Supabase Auth or
// magic links later means changing the actions in src/lib/actions/auth.ts — not the
// pages, forms, or other actions.
import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { SESSION_COOKIE, sessionCookieOptions, sessionExpiry } from "@/lib/session-cookie";
import type { User, UserRole } from "@/generated/prisma/client";
import type { Role } from "@/lib/permissions";

export { SESSION_COOKIE };

/** What UI components get to know about the signed-in user. */
export type SessionUser = Pick<User, "id" | "displayName" | "email"> & {
  /** False only for accounts created before email/password sign-in existed. */
  hasPassword: boolean;
  role: Role;
};

/**
 * Effective role: the account whose email matches ADMIN_EMAIL is the admin (exactly one,
 * by construction); otherwise whatever is stored (USER or MODERATOR).
 */
export function resolveRole(user: { email: string | null; role: UserRole }): Role {
  if (env.adminEmail && user.email === env.adminEmail) return "ADMIN";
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
 * The signed-in user for the current request, or null. Wrapped in React `cache` so
 * layouts, pages and actions in the same request share one database lookup.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const tokenHash = hashToken(token);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    select: {
      expiresAt: true,
      user: {
        select: { id: true, displayName: true, email: true, passwordHash: true, role: true, bannedAt: true },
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

  return {
    id: session.user.id,
    displayName: session.user.displayName,
    email: session.user.email,
    hasPassword: session.user.passwordHash !== null,
    role: resolveRole(session.user),
  };
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

/** Creates a session row and sets the cookie. Only callable from a Server Action or Route Handler. */
export async function createSession(userId: string): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = sessionExpiry();

  await prisma.session.create({
    data: { tokenHash: hashToken(token), userId, expiresAt },
  });

  const store = await cookies();
  store.set(SESSION_COOKIE, token, sessionCookieOptions(expiresAt));
}

/** Deletes the current session row (if any) and clears the cookie. */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  store.delete(SESSION_COOKIE);
}
