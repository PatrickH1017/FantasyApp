"use server";

// The two things a person does with a confirmation link: ask for one, and click it.
// The rules live in the service (src/lib/services/email-verification.ts); these check who's
// asking and how often.

import { getCurrentUser } from "@/lib/auth";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request";
import { confirmEmailVerification, sendEmailVerification } from "@/lib/services/email-verification";

export type VerificationState = { error?: string; sent?: boolean };

/** "Send it again" on your own profile. Rate-limited the same way password resets are. */
export async function requestEmailVerification(): Promise<VerificationState> {
  const user = await getCurrentUser();
  if (!user) return { error: "You need to be signed in." };
  if (!user.email) return { error: "Add an email first, then we can confirm it." };
  if (user.emailVerifiedAt) return { error: "That address is already confirmed." };

  const ip = await getClientIp();
  const [emailOk, ipOk] = await Promise.all([
    rateLimit(`verify:email:${user.email}`, LIMITS.verifyPerEmail.limit, LIMITS.verifyPerEmail.windowMs),
    rateLimit(`verify:ip:${ip}`, LIMITS.verifyPerIp.limit, LIMITS.verifyPerIp.windowMs),
  ]);
  if (!emailOk || !ipOk) return { error: "Too many emails. Try again in an hour." };

  const result = await sendEmailVerification(user.id, user.email);
  return result.ok ? { sent: true } : { error: result.error };
}

export type ConfirmState = { error?: string; email?: string };

/**
 * Clicking the link. A form submit rather than a plain page load on purpose: mail scanners
 * follow links in emails, and a token that a scanner can spend is a token the person never
 * got to use.
 */
export async function confirmEmail(_prev: ConfirmState, formData: FormData): Promise<ConfirmState> {
  const token = String(formData.get("token") ?? "");
  if (token.length < 20) return { error: "That link is incomplete — open the one from the email again." };
  const result = await confirmEmailVerification(token);
  return result.ok ? { email: result.email } : { error: result.error };
}
