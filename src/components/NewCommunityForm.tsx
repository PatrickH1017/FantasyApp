"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useActionState, useState } from "react";
import { createCommunity, type CommunityFormState } from "@/lib/actions/communities";
import { COMMUNITY_DESCRIPTION_MAX, COMMUNITY_NAME_MAX } from "@/lib/communities";

/** "Start a community": a name and a line about it. Anyone signed in; the rules are in src/lib/communities.ts. */
export function NewCommunityForm({ isSignedIn }: { isSignedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [state, action, pending] = useActionState<CommunityFormState, FormData>(createCommunity, {});

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90">
        + Start a community
      </button>
    );
  }
  if (!isSignedIn) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-edge bg-card p-4">
        <p className="text-sm text-muted">You need an account to start a community — reading is always open.</p>
        <Link href={`/welcome?next=${encodeURIComponent(pathname)}`} className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90">
          Sign in or sign up
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-2 rounded-xl border border-accent bg-card p-4">
      <input
        name="name"
        type="text"
        required
        autoFocus
        maxLength={COMMUNITY_NAME_MAX}
        defaultValue={state.values?.name}
        placeholder="Name — e.g. Home Run lovers, Dynasty Nerds"
        className="w-full rounded-lg border border-edge bg-bg px-3 py-2 text-sm font-medium outline-none placeholder:font-normal placeholder:text-muted focus:border-accent"
      />
      <textarea
        name="description"
        rows={2}
        maxLength={COMMUNITY_DESCRIPTION_MAX}
        defaultValue={state.values?.description}
        placeholder="What it's for (optional)"
        className="w-full resize-y rounded-lg border border-edge bg-bg px-3 py-2 text-sm outline-none placeholder:text-muted focus:border-accent"
      />
      <p className="text-xs text-muted">NFL team names are reserved — a team&apos;s own page is already its community.</p>
      {state.error && (
        <p role="alert" className="text-sm text-danger">
          {state.error}
        </p>
      )}
      <div className="flex items-center justify-end gap-2">
        <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-sm text-muted hover:bg-hover hover:text-fg">
          Cancel
        </button>
        <button type="submit" disabled={pending} className="rounded-lg bg-accent px-4 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-60">
          {pending ? "Creating…" : "Create"}
        </button>
      </div>
    </form>
  );
}
