"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { createThreadFor } from "@/lib/services/posts";

export type ThreadFormState = {
  error?: string;
  /** Echoed back so the form can keep what the user typed after a validation error. */
  values?: { title: string; body: string };
};

export async function createThread(
  playerId: string,
  _prev: ThreadFormState,
  formData: FormData,
): Promise<ThreadFormState> {
  const values = {
    title: String(formData.get("title") ?? ""),
    body: String(formData.get("body") ?? ""),
  };

  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to post.", values };

  const result = await createThreadFor(user, playerId, values);
  if (!result.ok) return { error: result.error, values };
  redirect(`/players/${playerId}/threads/${result.threadId}`);
}
