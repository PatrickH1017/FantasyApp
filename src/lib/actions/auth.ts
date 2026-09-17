"use server";

// Account Server Actions: sign up (name + email + password), sign in, sign out, and
// account settings. Browsing needs none of this — only writing does. See
// DESIGN_NOTES.md → Decisions → Auth.

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { createSession, destroySession, getCurrentUser, revokeOtherSessions } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { sendEmailVerification } from "@/lib/services/email-verification";
import { env } from "@/lib/env";
import { ContentFlagKind } from "@/generated/prisma/client";
import { recordFlag } from "@/lib/moderation/flags";
import { BLOCKED_MESSAGE, screenFields } from "@/lib/moderation/language";
import { canViewAs, type Role } from "@/lib/permissions";
import { authenticate, registerAccount } from "@/lib/services/accounts";
import { FANTASY_VIEW_COOKIE, VIEW_AS_COOKIE } from "@/lib/session-cookie";
import { firstIssueMessage, safeNextPath, toUsernameKey, updateAccountSchema, updateProfileSchema } from "@/lib/validation";

export type AuthFormState = {
  error?: string;
  /** Echoed back so a failed submit doesn't wipe the form (passwords are never echoed). */
  values?: { username?: string; email?: string };
};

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

export async function signUp(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = {
    username: String(formData.get("username") ?? ""),
    email: String(formData.get("email") ?? ""),
  };
  const result = await registerAccount({ ...values, password: formData.get("password") });
  if (!result.ok) return { error: result.error, values };

  await createSession(result.userId);
  redirect(safeNextPath(formData.get("next")));
}

export async function signIn(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const values = { email: String(formData.get("email") ?? "") };
  const result = await authenticate({ ...values, password: formData.get("password") });
  if (!result.ok) return { error: result.error, values };

  await createSession(result.userId);
  redirect(safeNextPath(formData.get("next")));
}

export async function signOut(formData: FormData): Promise<void> {
  await destroySession();
  redirect(safeNextPath(formData.get("next")));
}

export type AccountFormState = { error?: string; success?: string };

/**
 * Pick the award badge that rides along on your posts, or "" for none. You can only wear
 * something you actually hold — the check is here, not in the form.
 */
export async function setDisplayBadge(badge: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "You need to be signed in." };
  if (badge !== "") {
    const held = await prisma.userBadge.findUnique({ where: { userId_badge: { userId: user.id, badge } }, select: { badge: true } });
    if (!held) return { ok: false, error: "You don't have that badge." };
  }
  await prisma.user.update({ where: { id: user.id }, data: { displayBadge: badge === "" ? null : badge } });
  revalidatePath(`/u/${user.id}`);
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Your name, picture and bio. Renaming re-runs toUsernameKey(), so the same rule sign-up
 * enforces applies: two accounts can't hold names that collapse to the same key, and a
 * name with a reputation can't be shadowed by a look-alike.
 */
export async function updateProfile(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const user = await getCurrentUser();
  if (!user) return { error: "You need to be signed in." };

  const parsed = updateProfileSchema.safeParse({
    username: String(formData.get("username") ?? ""),
    displayName: String(formData.get("displayName") ?? ""),
    avatarUrl: String(formData.get("avatarUrl") ?? ""),
    bannerUrl: String(formData.get("bannerUrl") ?? ""),
    bannerFocus: formData.get("bannerFocus") ?? 50,
    bio: String(formData.get("bio") ?? ""),
  });
  if (!parsed.success) return { error: firstIssueMessage(parsed.error) };
  const { username, displayName, avatarUrl, bannerUrl, bannerFocus, bio } = parsed.data;

  const screening = screenFields(username, displayName, bio);
  if (screening.action === "block") {
    await recordFlag({ kind: ContentFlagKind.PROFILE, screening, text: `${username}

${bio}`, authorId: user.id, path: `/u/${user.id}` })
      .catch((err) => console.error("[profile] flag failed", err));
    return { error: BLOCKED_MESSAGE };
  }

  try {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        username,
        usernameKey: toUsernameKey(username),
        // Empty clears it: an account with no display name goes by its username.
        displayName: displayName || null,
        avatarUrl: avatarUrl || null,
        bannerUrl: bannerUrl || null,
        bannerFocus,
        bio: bio || null,
      },
    });
  } catch (err) {
    if (uniqueViolationTarget(err)?.includes("usernameKey")) return { error: "That name is taken." };
    throw err;
  }

  await recordFlag({
    kind: ContentFlagKind.PROFILE,
    screening,
    text: `${username}

${bio}`,
    authorId: user.id,
    targetId: user.id,
    path: `/u/${user.id}`,
  }).catch((err) => console.error("[profile] flag failed", err));

  // The name rides along on every byline, so the lists that show it have to be rebuilt.
  revalidatePath(`/u/${user.id}`);
  revalidatePath("/", "layout");
  return { success: "Saved." };
}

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
        ...(emailChanged ? { email, emailVerifiedAt: null } : {}),
        ...(newPassword ? { passwordHash: await hashPassword(newPassword) } : {}),
      },
    });
  } catch (err) {
    if (uniqueViolationTarget(err)?.includes("email")) {
      return { error: "That email is already on another account." };
    }
    throw err;
  }

  // A new password ends every other session — whoever had the old one is out.
  if (newPassword) await revokeOtherSessions(user.id);

  if (emailChanged) {
    const sent = await sendEmailVerification(user.id, email);
    revalidatePath(`/u/${user.id}`);
    return sent.ok
      ? { success: "Saved. Check the new address for a confirmation link." }
      : { success: "Saved.", error: sent.error };
  }

  return { success: "Saved." };
}

/**
 * "View as": browse the site as a lower role (admin → moderator/user, moderator → user),
 * or `null` to go back to your own. The cookie can't raise a role — getCurrentUser()
 * ignores any value above the real one — so the only check here is that it's a real role.
 */
export async function setViewAs(role: Role | null): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  const store = await cookies();
  if (role === null || !canViewAs(user.actualRole, role)) {
    store.delete(VIEW_AS_COOKIE);
  } else {
    store.set(VIEW_AS_COOKIE, role, { path: "/", sameSite: "lax", httpOnly: true, secure: env.isProduction });
  }
  revalidatePath("/", "layout");
}

/** Fantasy "manager view": a commissioner browsing a league as a plain member. Off = commissioner view. */
export async function setFantasyView(mode: "manager" | "commissioner"): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  const store = await cookies();
  if (mode === "manager") store.set(FANTASY_VIEW_COOKIE, "manager", { path: "/", sameSite: "lax", httpOnly: true, secure: env.isProduction });
  else store.delete(FANTASY_VIEW_COOKIE);
  revalidatePath("/fantasy", "layout");
}
