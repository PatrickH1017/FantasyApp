"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { PollEditor } from "@/components/PollEditor";
import { createThread, type ThreadFormState } from "@/lib/actions/threads";
import { THREAD_BODY_MAX, THREAD_TITLE_MAX } from "@/lib/validation";

type Props = {
  playerId: string;
  playerName: string;
  isSignedIn: boolean;
};

export function NewThreadForm({ playerId, playerName, isSignedIn }: Props) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<ThreadFormState, FormData>(
    createThread.bind(null, playerId),
    {},
  );

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-4 w-full rounded-xl border border-edge bg-card px-4 py-3 text-left text-sm text-muted transition-colors hover:border-accent hover:text-fg"
      >
        Start a thread about {playerName}…
      </button>
    );
  }

  if (!isSignedIn) {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-card p-4">
        <p className="text-sm text-muted">You need an account to post — reading is always open.</p>
        <Link
          href={`/welcome?next=${encodeURIComponent(`/players/${playerId}`)}`}
          className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90"
        >
          Sign in or sign up
        </Link>
      </div>
    );
  }

  return (
    <form action={action} className="mb-4 space-y-2 rounded-xl border border-accent bg-card p-4">
      <input
        name="title"
        type="text"
        required
        autoFocus
        maxLength={THREAD_TITLE_MAX}
        defaultValue={state.values?.title}
        placeholder="Title — e.g. Start him over Jacobs this week?"
        className="w-full rounded-lg border border-edge bg-bg px-3 py-2 text-sm font-medium outline-none placeholder:font-normal placeholder:text-muted focus:border-accent"
      />
      <textarea
        name="body"
        rows={4}
        maxLength={THREAD_BODY_MAX}
        defaultValue={state.values?.body}
        placeholder="Context, links, your take (optional)"
        className="w-full resize-y rounded-lg border border-edge bg-bg px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
      />
      <PollEditor player={{ id: playerId, name: playerName }} />
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-hover hover:text-fg"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60"
        >
          {pending ? "Posting…" : "Post thread"}
        </button>
      </div>
    </form>
  );
}
