"use server";

// Sign-in / sign-out Server Actions. v1 identity is a display name only — see
// DESIGN_NOTES.md → Decisions → Auth for why, and for the upgrade path.

import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { createSession, destroySession } from "@/lib/auth";
import { displayNameSchema, firstIssueMessage, safeNextPath } from "@/lib/validation";

export type SignInState = { error?: string };

export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = displayNameSchema.safeParse(formData.get("displayName"));
  if (!parsed.success) {
    return { error: firstIssueMessage(parsed.error) };
  }

  const user = await prisma.user.create({
    data: { displayName: parsed.data },
    select: { id: true },
  });
  await createSession(user.id);

  redirect(safeNextPath(formData.get("next")));
}

export async function signOut(formData: FormData): Promise<void> {
  await destroySession();
  redirect(safeNextPath(formData.get("next")));
}
