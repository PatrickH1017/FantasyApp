"use client";

import { useActionState } from "react";
import { createComment, type CommentFormState } from "@/lib/actions/comments";
import { SignInForm } from "@/components/SignInForm";
import { COMMENT_BODY_MAX } from "@/lib/validation";

type Props = {
  threadId: string;
  threadPath: string;
  isSignedIn: boolean;
};

export function CommentForm({ threadId, threadPath, isSignedIn }: Props) {
  const [state, action, pending] = useActionState<CommentFormState, FormData>(
    createComment.bind(null, threadId),
    { submitted: 0 },
  );

  if (!isSignedIn) {
    return (
      <div className="rounded-xl border border-edge bg-card p-4">
        <p className="mb-2 text-sm text-muted">Pick a name to join the conversation.</p>
        <SignInForm next={threadPath} compact />
      </div>
    );
  }

  return (
    // Keyed on the submit counter so a successful post clears the textarea.
    <form key={state.submitted} action={action} className="space-y-2">
      <textarea
        name="body"
        rows={3}
        required
        maxLength={COMMENT_BODY_MAX}
        defaultValue={state.values?.body}
        placeholder="Add a comment"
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
          {pending ? "Posting…" : "Comment"}
        </button>
      </div>
    </form>
  );
}
