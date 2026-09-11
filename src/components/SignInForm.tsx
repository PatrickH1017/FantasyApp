"use client";

import { useActionState } from "react";
import { signIn, type SignInState } from "@/lib/actions/auth";
import { DISPLAY_NAME_MAX } from "@/lib/validation";

type Props = {
  /** Where to send the user afterwards (same-site path). */
  next: string;
  /** Inline variant used inside post/comment forms when signed out. */
  compact?: boolean;
  autoFocus?: boolean;
};

export function SignInForm({ next, compact = false, autoFocus = false }: Props) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signIn, {});

  return (
    <form action={action} className={compact ? "flex flex-wrap items-center gap-2" : "space-y-3"}>
      <input type="hidden" name="next" value={next} />
      <label className={compact ? "flex-1" : "block"}>
        {!compact && <span className="mb-1 block text-sm font-medium">Display name</span>}
        <input
          name="displayName"
          type="text"
          required
          maxLength={DISPLAY_NAME_MAX}
          autoComplete="nickname"
          autoFocus={autoFocus}
          placeholder={compact ? "Pick a name to post" : "e.g. Mike from the group chat"}
          className="w-full rounded-lg border border-edge bg-card px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
      >
        {pending ? "…" : compact ? "Go" : "Start posting"}
      </button>
      {state.error && (
        <p role="alert" className="w-full text-sm text-danger">
          {state.error}
        </p>
      )}
    </form>
  );
}
