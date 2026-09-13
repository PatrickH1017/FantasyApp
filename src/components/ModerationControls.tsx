"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteComment, deleteThread, setBanned, setModerator } from "@/lib/actions/moderation";
import type { Role } from "@/lib/permissions";
import { ROLE_LABEL } from "@/lib/permissions";

/** Achievement badges (e.g. "🏆 Called it 2026"). Compact: emoji only, full label on hover. */
export function UserBadges({ badges }: { badges: { badge: string; label: string }[] }) {
  if (badges.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5">
      {badges.map((b) => (
        <span
          key={b.badge}
          title={b.label}
          aria-label={b.label}
          className="cursor-default rounded bg-amber-100 px-1 py-px text-[11px] leading-4 dark:bg-amber-900/50"
        >
          {b.label.split(" ")[0]}
        </span>
      ))}
    </span>
  );
}

/** Small "mod" / "admin" tag next to a name. Renders nothing for regular users. */
export function RoleBadge({ role }: { role: Role }) {
  const label = ROLE_LABEL[role];
  if (!label) return null;
  return (
    <span
      className={`rounded px-1 py-px text-[10px] font-bold uppercase tracking-wide ${
        role === "ADMIN" ? "bg-accent text-accent-fg" : "bg-accent-soft text-accent"
      }`}
    >
      {label}
    </span>
  );
}

/**
 * Text-link delete with a confirm. Used for both threads and comments.
 * `redirectAfter` is for the thread's own page (there's nothing left to show there);
 * everywhere else the surrounding list just refreshes.
 */
export function DeleteButton({
  kind,
  id,
  redirectAfter = false,
  className = "",
}: {
  kind: "thread" | "comment";
  id: string;
  redirectAfter?: boolean;
  className?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function click() {
    setError(null);
    startTransition(async () => {
      const result =
        kind === "thread" ? await deleteThread(id, { redirect: redirectAfter }) : await deleteComment(id);
      if (result && !result.ok) setError(result.error);
      else if (!redirectAfter) router.refresh();
    });
  }

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <ConfirmButton
        question={`Delete this ${kind}?`}
        detail="This can't be undone."
        confirmLabel="Delete"
        danger
        onConfirm={click}
        disabled={pending}
        className="text-xs text-muted hover:text-danger hover:underline disabled:opacity-60"
      >
        {pending ? "deleting…" : "delete"}
      </ConfirmButton>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

/** Admin-only toggle on another user's profile. */
export function ModeratorToggle({ userId, isModerator }: { userId: string; isModerator: boolean }) {
  const [state, setState] = useState(isModerator);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function click() {
    const next = !state;
    if (!window.confirm(next ? "Make this user a moderator?" : "Remove moderator status?")) return;
    setError(null);
    setState(next);
    startTransition(async () => {
      const result = await setModerator(userId, next);
      if (!result.ok) {
        setState(!next);
        setError(result.error);
      }
    });
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={click}
        disabled={pending}
        className="rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium hover:border-accent disabled:opacity-60"
      >
        {state ? "Remove moderator" : "Make moderator"}
      </button>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

/** Mod/admin toggle on another user's profile: suspend or reinstate the account. */
export function BanToggle({ userId, isBanned }: { userId: string; isBanned: boolean }) {
  const [state, setState] = useState(isBanned);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function click() {
    const next = !state;
    if (
      !window.confirm(
        next
          ? "Suspend this account? They'll be signed out everywhere and won't be able to post, vote or sign in. Their content stays."
          : "Reinstate this account?",
      )
    )
      return;
    setError(null);
    setState(next);
    startTransition(async () => {
      const result = await setBanned(userId, next);
      if (!result.ok) {
        setState(!next);
        setError(result.error);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={click}
        disabled={pending}
        className={`rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium disabled:opacity-60 ${
          state ? "hover:border-accent" : "text-muted hover:border-danger hover:text-danger"
        }`}
      >
        {state ? "Reinstate account" : "Suspend account"}
      </button>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}
