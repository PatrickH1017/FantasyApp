"use server";

// Account Server Actions: sign up (name + email + password), sign in, sign out, and
// account settings. Browsing needs none of this — only writing does. See
// DESIGN_NOTES.md → Decisions → Auth.

import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { createSession, destroySession, getCurrentUser } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { LIMITS, rateLimit } from "@/lib/rate-limit";
import { getClientIp } from "@/lib/request";
import {
  firstIssueMessage,
  safeNextPath,
  signInSchema,
  signUpSchema,
  toNameKey,
  updateAccountSchema,
} from "@/lib/validation";

export type AuthFormState = {
  error?: string;
  /** Echoed back so a failed submit doesn't wipe the form (passwords are never echoed). */
  values?: { displayName?: string; email?: string };
};

function uniqueViolationTarget(err: unknown): string | null {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    const target = err.meta?.target;
    return Array.isArray(target) ? target.join(",") : String(target ?? "");
  }
  return null;
}

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = {
    displayName: String(formData.get("displayName") ?? ""),
    email: String(formData.get("email") ?? ""),
  };
  const parsed = signUpSchema.safeParse({ ...values, password: formData.get("password") });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error), values };

  const { displayName, email, password } = parsed.data;

  const ip = await getClientIp();
  if (!(await rateLimit(`signup:ip:${ip}`, LIMITS.signUpPerIp.limit, LIMITS.signUpPerIp.windowMs))) {
    return { error: "Too many accounts created from this connection. Try again later.", values };
  }

  let userId: string;
  try {
    const user = await prisma.user.create({
      data: {
        displayName,
        nameKey: toNameKey(displayName),
        email,
        passwordHash: await hashPassword(password),
      },
      select: { id: true },
    });
    userId = user.id;
  } catch (err) {
    const target = uniqueViolationTarget(err);
    if (target?.includes("email")) {
      return { error: "There's already an account with that email — sign in below.", values };
    }
    if (target?.includes("nameKey")) {
      return { error: `"${displayName}" is taken. Try another name.`, values };
    }
    throw err;
  }

  await createSession(userId);
  redirect(safeNextPath(formData.get("next")));
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = { email: String(formData.get("email") ?? "") };
  const parsed = signInSchema.safeParse({ ...values, password: formData.get("password") });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error), values };

  const ip = await getClientIp();
  const [emailOk, ipOk] = await Promise.all([
    rateLimit(`signin:email:${parsed.data.email}`, LIMITS.signInPerEmail.limit, LIMITS.signInPerEmail.windowMs),
    rateLimit(`signin:ip:${ip}`, LIMITS.signInPerIp.limit, LIMITS.signInPerIp.windowMs),
  ]);
  if (!emailOk || !ipOk) {
    return { error: "Too many sign-in attempts. Wait 15 minutes and try again.", values };
  }

  const user = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true, passwordHash: true, bannedAt: true },
  });
  // Same message for "no such email" and "wrong password" so the form doesn't reveal
  // which emails have accounts.
  const ok = user?.passwordHash ? await verifyPassword(parsed.data.password, user.passwordHash) : false;
  if (!user || !ok) return { error: "Email or password didn't match.", values };
  if (user.bannedAt) return { error: "This account has been suspended.", values };

  await createSession(user.id);
  redirect(safeNextPath(formData.get("next")));
}

export async function signOut(formData: FormData): Promise<void> {
  await destroySession();
  redirect(safeNextPath(formData.get("next")));
}

export type AccountFormState = { error?: string; success?: string };

/**
 * Change email and/or password. Accounts that predate passwords (no passwordHash) can set
 * both without a current password — that's how they "finish setting up".
 */
export async function updateAccount(
  _prev: AccountFormState,
  formData: FormData,
): Promise<AccountFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "You need to be signed in." };

  const parsed = updateAccountSchema.safeParse({
    email: String(formData.get("email") ?? ""),
    newPassword: String(formData.get("newPassword") ?? ""),
    currentPassword: String(formData.get("currentPassword") ?? ""),
  });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  const { email, newPassword, currentPassword } = parsed.data;

  const emailChanged = email !== "" && email !== user.email;
  if (!emailChanged && newPassword === "") return { error: "Nothing to change." };
  if (!user.email && email === "") return { error: "Add an email so you can sign in." };
  if (!user.hasPassword && newPassword === "") return { error: "Choose a password so you can sign in." };

  if (user.hasPassword) {
    const row = await prisma.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
    const ok = row?.passwordHash ? await verifyPassword(currentPassword, row.passwordHash) : false;
    if (!ok) return { error: "Current password didn't match." };
  }

  try {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        ...(emailChanged ? { email } : {}),
        ...(newPassword ? { passwordHash: await hashPassword(newPassword) } : {}),
      },
    });
  } catch (err) {
    if (uniqueViolationTarget(err)?.includes("email")) {
      return { error: "That email is already on another account." };
    }
    throw err;
  }

  return { success: "Saved." };
}
