"use server";

import { getCurrentUser } from "@/lib/auth";
import { createCommentFor } from "@/lib/services/posts";

export type CommentFormState = {
  error?: string;
  /** Incremented on success so the form can reset itself. */
  submitted: number;
  values?: { body: string };
};

export async function createComment(
  threadId: string,
  parentId: string | null,
  prev: CommentFormState,
  formData: FormData,
): Promise<CommentFormState> {
  const values = { body: String(formData.get("body") ?? "") };

  const user = await getCurrentUser();
  if (!user) return { ...prev, error: "Sign in to comment.", values };

  const result = await createCommentFor(user, threadId, { ...values, parentId });
  if (!result.ok) return { ...prev, error: result.error, values };
  return { submitted: prev.submitted + 1 };
}
