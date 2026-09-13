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

/**
 * The staff mark next to a name: a gold crown for the admin, silver for a moderator —
 * the old RuneScape convention, which reads instantly and takes less room than a word.
 * Drawn rather than an emoji so the two tiers are actually different colours. `showLabel`
 * spells the tier out, for the profile page where there's room for it.
 */
export function RoleBadge({ role, showLabel = false }: { role: Role; showLabel?: boolean }) {
  const label = ROLE_LABEL[role];
  if (!label) return null;
  const gold = role === "ADMIN";
  const title = gold ? "Admin" : "Moderator";
  return (
    <span title={title} className="inline-flex items-center gap-1 align-middle">
      <svg viewBox="0 0 16 14" width="14" height="12" role="img" aria-label={title} className="shrink-0">
        <path
          d="M1.6 4.2 L5.2 8.2 L8 2.6 L10.8 8.2 L14.4 4.2 L13.2 12.4 H2.8 Z"
          fill={gold ? "#f2c14e" : "#c8ccd4"}
          stroke={gold ? "#a9761a" : "#7f8791"}
          strokeWidth="1"
          strokeLinejoin="round"
        />
        <circle cx="1.6" cy="4.2" r="1.3" fill={gold ? "#f7dc8a" : "#e2e5ea"} stroke={gold ? "#a9761a" : "#7f8791"} strokeWidth="0.8" />
        <circle cx="8" cy="2.6" r="1.4" fill={gold ? "#f7dc8a" : "#e2e5ea"} stroke={gold ? "#a9761a" : "#7f8791"} strokeWidth="0.8" />
        <circle cx="14.4" cy="4.2" r="1.3" fill={gold ? "#f7dc8a" : "#e2e5ea"} stroke={gold ? "#a9761a" : "#7f8791"} strokeWidth="0.8" />
      </svg>
      {showLabel && <span className="text-xs font-semibold text-muted">{title}</span>}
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
