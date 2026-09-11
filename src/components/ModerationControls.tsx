"use client";

import { useState, useTransition } from "react";
import { deleteComment, deleteThread, setModerator } from "@/lib/actions/moderation";
import type { Role } from "@/lib/permissions";
import { ROLE_LABEL } from "@/lib/permissions";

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

/** Text-link delete with a confirm. Used for both threads and comments. */
export function DeleteButton({
  kind,
  id,
  className = "",
}: {
  kind: "thread" | "comment";
  id: string;
  className?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function click() {
    if (!window.confirm(`Delete this ${kind}? This can't be undone.`)) return;
    setError(null);
    startTransition(async () => {
      const result = kind === "thread" ? await deleteThread(id) : await deleteComment(id);
      if (result && !result.ok) setError(result.error);
    });
  }

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <button
        type="button"
        onClick={click}
        disabled={pending}
        className="text-xs text-muted hover:text-danger hover:underline disabled:opacity-60"
      >
        {pending ? "deleting…" : "delete"}
      </button>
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
