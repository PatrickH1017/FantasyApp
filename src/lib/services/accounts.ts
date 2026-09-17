// Sign-up and sign-in, shared by the website's Server Actions and the mobile app's
// /api/v1/auth routes. Validates, rate-limits, and checks credentials — but issues no
// session: the caller decides between a cookie (web) and a bearer token (app).
import "server-only";

import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { hashPassword, verifyPassword } from "@/lib/password";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request";
import { ContentFlagKind } from "@/generated/prisma/client";
import { recordFlag } from "@/lib/moderation/flags";
import { BLOCKED_MESSAGE, screenText } from "@/lib/moderation/language";
import { firstIssueMessage, signInSchema, signUpSchema, toUsernameKey } from "@/lib/validation";
import { FOUNDING_BADGE, FOUNDING_MEMBERS } from "@/lib/badges";
import { sendEmailVerification } from "@/lib/services/email-verification";

export type AccountResult = { ok: true; userId: string } | { ok: false; error: string };

/**
 * Which unique constraint a P2002 hit. Checked by shape, not `instanceof`: the dev bundler
 * gives each server layer its own copy of the generated Prisma classes while the client
 * itself is a singleton on globalThis, so an error thrown in one layer fails `instanceof`
 * in another. The pg driver adapter (Prisma 7) also leaves `meta.target` empty and names
 * the constraint in the message instead ("… on the constraint: `User_email_key`").
 */
function uniqueViolationTarget(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  const e = err as { code?: unknown; meta?: { target?: unknown }; message?: unknown };
  if (e.code !== "P2002") return null;
  const target = e.meta?.target;
  const named = Array.isArray(target) ? target.join(",") : typeof target === "string" ? target : "";
  if (named) return named;
  return /constraint: `([^`]+)`/.exec(String(e.message ?? ""))?.[1] ?? "";
}

/** Creates an account. `input` is raw (form or JSON) — validation happens here. */
export async function registerAccount(input: {
  username: unknown;
  email: unknown;
  password: unknown;
}): Promise<AccountResult> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };
  const { username, email, password } = parsed.data;

  const ip = await getClientIp();
  if (!(await rateLimit(`signup:ip:${ip}`, LIMITS.signUpPerIp.limit, LIMITS.signUpPerIp.windowMs))) {
    return { ok: false, error: "Too many accounts created from this connection. Try again later." };
  }

  // A name nobody can report their way out of seeing: screened before the account exists.
  const screening = screenText(username);
  if (screening.action === "block") {
    await recordFlag({ kind: ContentFlagKind.PROFILE, screening, text: username, authorId: null })
      .catch((err) => console.error("[accounts] flag failed", err));
    return { ok: false, error: BLOCKED_MESSAGE };
  }

  try {
    const user = await prisma.user.create({
      data: { username, usernameKey: toUsernameKey(username), email, passwordHash: await hashPassword(password) },
      select: { id: true },
    });
    // The first hundred accounts keep a founding badge. Counted after the insert, so the
    // hundredth person gets it and the hundred-and-first doesn't; a failure here is not
    // worth failing a sign-up over.
    await grantFoundingBadge(user.id).catch((err) => console.error("[accounts] founding badge failed", err));
    await sendEmailVerification(user.id, email).catch((err) => console.error("[accounts] verification email failed", err));
    await recordFlag({ kind: ContentFlagKind.PROFILE, screening, text: username, authorId: user.id, targetId: user.id, path: `/u/${user.id}` })
      .catch((err) => console.error("[accounts] flag failed", err));
    return { ok: true, userId: user.id };
  } catch (err) {
    const target = uniqueViolationTarget(err);
    if (target?.includes("email")) {
      return { ok: false, error: "There's already an account with that email — sign in instead." };
    }
    if (target?.includes("usernameKey")) {
      return { ok: false, error: `"${username}" is taken. Try another name.` };
    }
    throw err;
  }
}

/** Gives the founding badge to a new account while the first `FOUNDING_MEMBERS` are still open. */
async function grantFoundingBadge(userId: string): Promise<void> {
  const accounts = await prisma.user.count();
  if (accounts > FOUNDING_MEMBERS) return;
  await prisma.userBadge.upsert({
    where: { userId_badge: { userId, badge: FOUNDING_BADGE.id } },
    update: {},
    create: { userId, badge: FOUNDING_BADGE.id, label: FOUNDING_BADGE.label },
  });
}

/**
 * A hash of nothing in particular, verified against when there is no account (or no
 * password) for the address, so "no such email" costs the same scrypt work as "wrong
 * password" and the response time doesn't say which it was.
 */
let decoyHash: Promise<string> | null = null;
function decoy(): Promise<string> {
  return (decoyHash ??= hashPassword(randomBytes(16).toString("base64url")));
}

/** Checks email + password. One message — and one timing — for "no such email" and "wrong password" on purpose. */
export async function authenticate(input: { email: unknown; password: unknown }): Promise<AccountResult> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: firstIssueMessage(parsed.error) };

  const ip = await getClientIp();
  const [emailOk, ipOk] = await Promise.all([
    rateLimit(`signin:email:${parsed.data.email}`, LIMITS.signInPerEmail.limit, LIMITS.signInPerEmail.windowMs),
    rateLimit(`signin:ip:${ip}`, LIMITS.signInPerIp.limit, LIMITS.signInPerIp.windowMs),
  ]);
  if (!emailOk || !ipOk) return { ok: false, error: "Too many sign-in attempts. Wait 15 minutes and try again." };

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true, passwordHash: true, bannedAt: true },
  });
  const ok = user?.passwordHash ? await verifyPassword(parsed.data.password, user.passwordHash) : !(await verifyPassword(parsed.data.password, await decoy()));
  if (!user?.passwordHash || !ok) return { ok: false, error: "Email or password didn't match." };
  if (user.bannedAt) return { ok: false, error: "This account has been suspended." };
  return { ok: true, userId: user.id };
}
