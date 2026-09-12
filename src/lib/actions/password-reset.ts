"use server";

// "Forgot password" flow. Request → email a single-use link → set a new password.
// Deliberately never reveals whether an email has an account.

import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { createSession } from "@/lib/auth";
import { env } from "@/lib/env";
import { isMailConfigured, sendEmail } from "@/lib/mailer";
import { hashPassword } from "@/lib/password";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { getAppUrl, getClientIp } from "@/lib/request";
import { SITE } from "@/lib/site";
import { emailSchema, firstIssueMessage, passwordSchema } from "@/lib/validation";

export type ResetRequestState = { error?: string; sent?: boolean };

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function requestPasswordReset(
  _prev: ResetRequestState,
  formData: FormData,
): Promise<ResetRequestState> {
  if (!isMailConfigured()) {
    return {
      error: "Password reset isn't set up on this site yet. Contact us and we'll sort it out.",
    };
  }

  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  const email = parsed.data;

  const ip = await getClientIp();
  const [emailOk, ipOk] = await Promise.all([
    rateLimit(`reset:email:${email}`, LIMITS.resetPerEmail.limit, LIMITS.resetPerEmail.windowMs),
    rateLimit(`reset:ip:${ip}`, LIMITS.resetPerIp.limit, LIMITS.resetPerIp.windowMs),
  ]);
  if (!emailOk || !ipOk) {
    return { error: "Too many reset requests. Try again in an hour." };
  }

  const user = await prisma.user.findUnique({ where: { email }, select: { id: true, displayName: true } });

  // Always report success from here on, so the form can't be used to probe for accounts.
  if (user) {
    const token = randomBytes(32).toString("base64url");
    await prisma.passwordReset.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(Date.now() + env.passwordResetMinutes * 60_000),
      },
    });

    const link = `${await getAppUrl()}/reset?token=${token}`;
    try {
      await sendEmail({
        to: email,
        subject: `Reset your ${SITE.name} password`,
        text: [
          `Hi ${user.displayName},`,
          ``,
          `Someone (hopefully you) asked to reset the password for your ${SITE.name} account.`,
          `Open this link within ${env.passwordResetMinutes} minutes to choose a new one:`,
          ``,
          link,
          ``,
          `If you didn't ask for this, you can ignore this email — your password won't change.`,
        ].join("\n"),
      });
    } catch (err) {
      // A provider hiccup shouldn't be a crash page. The unused token simply expires.
      console.error("[password-reset] email failed", err);
      return { error: "We couldn't send the email just now. Try again in a minute, or contact us." };
    }
  }

  return { sent: true };
}

const resetSchema = z.object({
  token: z.string().min(20, "That reset link is incomplete."),
  password: passwordSchema,
});

export type ResetPasswordState = { error?: string };

export async function resetPassword(
  _prev: ResetPasswordState,
  formData: FormData,
): Promise<ResetPasswordState> {
  const parsed = resetSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };

  const reset = await prisma.passwordReset.findUnique({
    where: { tokenHash: hashToken(parsed.data.token) },
    select: { id: true, userId: true, expiresAt: true, usedAt: true },
  });
  if (!reset || reset.usedAt || reset.expiresAt.getTime() < Date.now()) {
    return { error: "That reset link is invalid or has expired. Request a new one." };
  }

  const passwordHash = await hashPassword(parsed.data.password);
  await prisma.$transaction([
    prisma.user.update({ where: { id: reset.userId }, data: { passwordHash } }),
    prisma.passwordReset.update({ where: { id: reset.id }, data: { usedAt: new Date() } }),
    // Anyone holding an old session (say, on a lost phone) is signed out.
    prisma.session.deleteMany({ where: { userId: reset.userId } }),
  ]);

  await createSession(reset.userId);
  redirect("/");
}
