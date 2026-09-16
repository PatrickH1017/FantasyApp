// Confirming that the address on an account is really the account holder's. Shared by
// sign-up (which sends the first link automatically) and the "send it again" button on the
// profile, so the token rules live in one place.
//
// Deliberately the same shape as the password-reset flow: a random token, only its hash
// stored, single-use, expiring. The difference is that this one carries the address it was
// sent to — someone who changes their email while a link is in flight must not be able to
// confirm the new address with the old link.
import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { isMailConfigured, sendEmail } from "@/lib/mailer";
import { getAppUrl } from "@/lib/request";
import { SITE } from "@/lib/site";

/** How long a confirmation link lasts. Longer than a password reset — it's less sensitive. */
const VERIFY_HOURS = 48;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type VerificationSend = { ok: true } | { ok: false; error: string };

/**
 * Sends (or re-sends) the confirmation link. Any outstanding links for the account are
 * dropped first, so the newest email is the one that works and an old inbox copy can't be
 * used later. A mail failure is reported rather than thrown: the caller decides whether
 * that's worth failing the whole operation (at sign-up it isn't).
 */
export async function sendEmailVerification(userId: string, email: string): Promise<VerificationSend> {
  if (!isMailConfigured()) return { ok: false, error: "Email isn't set up on this site yet." };

  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.emailVerification.deleteMany({ where: { userId } }),
    prisma.emailVerification.create({
      data: {
        userId,
        email,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + VERIFY_HOURS * 60 * 60_000),
      },
    }),
  ]);

  const link = `${await getAppUrl()}/verify?token=${token}`;
  try {
    await sendEmail({
      to: email,
      subject: `Confirm your email for ${SITE.name}`,
      text: [
        `Welcome to ${SITE.name}.`,
        ``,
        `Confirm this address so we know it's yours — it's how you get back in if you ever`,
        `forget your password, and it's what lets you change your username later.`,
        ``,
        link,
        ``,
        `The link works for ${VERIFY_HOURS} hours. If you didn't create this account, ignore this email.`,
      ].join("\n"),
    });
  } catch (err) {
    console.error("[verify] email failed", err);
    return { ok: false, error: "We couldn't send the email just now. Try again in a minute." };
  }
  return { ok: true };
}

export type VerificationResult = { ok: true; email: string } | { ok: false; error: string };

/**
 * Confirms a token. Single-use and time-limited, and it only counts for the address it was
 * sent to — if the account's email has changed since, the link is refused rather than
 * stamping the new address as confirmed.
 */
export async function confirmEmailVerification(token: string): Promise<VerificationResult> {
  const record = await prisma.emailVerification.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { id: true, userId: true, email: true, expiresAt: true, usedAt: true, user: { select: { email: true } } },
  });
  if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
    return { ok: false, error: "That link is invalid or has expired. Send yourself a new one from your profile." };
  }
  if (record.user.email !== record.email) {
    return { ok: false, error: "That link was sent to a different address than the one on this account. Send a new one." };
  }

  await prisma.$transaction([
    prisma.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } }),
    prisma.emailVerification.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
  ]);
  return { ok: true, email: record.email };
}

/** Kept with the sender so the copy above and the expiry can't drift apart. */
export const VERIFICATION_HOURS = VERIFY_HOURS;
export const VERIFICATION_RESET_MINUTES = env.passwordResetMinutes;
