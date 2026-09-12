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
  // The poll editor submits its options as JSON in a hidden field; empty = no poll.
  let poll: unknown = null;
  const raw = formData.get("poll");
  if (typeof raw === "string" && raw.trim()) {
    try {
      poll = JSON.parse(raw);
    } catch {
      return { error: "The poll couldn't be read — try again.", values };
    }
  }

  const user = await getCurrentUser();
  if (!user) return { error: "Sign in to post.", values };

  const result = await createThreadFor(user, playerId, { ...values, poll });
  if (!result.ok) return { error: result.error, values };
  redirect(`/players/${playerId}/threads/${result.threadId}`);
}
