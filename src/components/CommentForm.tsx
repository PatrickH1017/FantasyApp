"use client";

import Link from "next/link";
import { useActionState } from "react";
import { MentionTextarea } from "@/components/MentionTextarea";
import { createComment, type CommentFormState } from "@/lib/actions/comments";
import { COMMENT_BODY_MAX } from "@/lib/validation";

type Props = {
  threadId: string;
  threadPath: string;
  isSignedIn: boolean;
  /** Set when this form is answering a comment rather than starting one. */
  parentId?: string | null;
  placeholder?: string;
  /** Called after a reply posts, so the row can close its form again. */
  onPosted?: () => void;
};

export function CommentForm({ threadId, threadPath, isSignedIn, parentId = null, placeholder, onPosted }: Props) {
  const [state, action, pending] = useActionState<CommentFormState, FormData>(
    createComment.bind(null, threadId, parentId),
    { submitted: 0 },
  );

  if (!isSignedIn) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-card p-4">
        <p className="text-sm text-muted">Sign in to join the conversation.</p>
        <Link
          href={`/welcome?next=${encodeURIComponent(threadPath)}`}
          className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90"
        >
          Sign in or sign up
        </Link>
      </div>
    );
  }

  return (
    // Keyed on the submit counter so a successful post clears the textarea.
    <form
      key={state.submitted}
      action={action}
      className="space-y-2"
      // A reply closes its form once it lands; the count only moves on success.
      ref={(el) => {
        if (el && state.submitted > 0) onPosted?.();
      }}
    >
      <MentionTextarea
        name="body"
        rows={3}
        required
        maxLength={COMMENT_BODY_MAX}
        defaultValue={state.values?.body}
        placeholder={placeholder ?? "Add a comment — @ to mention someone"}
        className="w-full resize-y rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
      />
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Posting…" : parentId ? "Reply" : "Comment"}
        </button>
      </div>
    </form>
  );
}
