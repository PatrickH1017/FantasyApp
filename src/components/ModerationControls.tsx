"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { deleteComment, deleteThread, setBanned, setUserBadge, setUserRole } from "@/lib/actions/moderation";
import { isStaffBadge, STAFF_BADGES, STAFF_BADGE_IDS, type StaffBadgeId } from "@/lib/badges";
import type { Role } from "@/lib/permissions";
import { ROLE_LABEL } from "@/lib/permissions";

/**
 * The marks next to a name. The three identity ones get their own look — a drawn "A" for an
 * analyst, a check for verified and creator accounts — and everything else (awards like
 * "🏆 Called it 2026") keeps the amber pill it always had.
 */
export function UserBadges({ badges }: { badges: { badge: string; label: string }[] }) {
  if (badges.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5">
      {badges.map((b) =>
        isStaffBadge(b.badge) ? (
          <StaffMark key={b.badge} id={b.badge} />
        ) : (
          <span
            key={b.badge}
            title={b.label}
            aria-label={b.label}
            className="cursor-default rounded bg-amber-100 px-1 py-px text-[11px] leading-4 dark:bg-amber-900/50"
          >
            {b.label.split(" ")[0]}
          </span>
        ),
      )}
    </span>
  );
}

/** An analyst's "A", or the check a verified account carries. */
export function StaffMark({ id }: { id: StaffBadgeId }) {
  const badge = STAFF_BADGES[id];
  if (id === "analyst") {
    return (
      <span
        title={`${badge.label} — ${badge.description}`}
        aria-label={badge.label}
        className="inline-flex h-[15px] w-[15px] items-center justify-center rounded-[4px] bg-accent text-[10px] font-black leading-none text-accent-fg"
      >
        A
      </span>
    );
  }
  return (
    <svg viewBox="0 0 16 16" width="15" height="15" role="img" aria-label={badge.label} className="shrink-0">
      <title>{`${badge.label} — ${badge.description}`}</title>
      <circle cx="8" cy="8" r="7" fill="var(--accent)" />
      <path d="M4.6 8.3 L6.9 10.6 L11.4 5.9" fill="none" stroke="var(--accent-fg)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Small "mod" / "admin" tag next to a name. Renders nothing for regular users. */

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
  const goldStones = gold || role === "TRUSTED";
  const title = gold ? "Admin" : role === "TRUSTED" ? "Trusted" : "Moderator";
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
        <circle cx="1.6" cy="4.2" r="1.3" fill={goldStones ? "#f7dc8a" : "#e2e5ea"} stroke={goldStones ? "#a9761a" : "#7f8791"} strokeWidth="0.8" />
        <circle cx="8" cy="2.6" r="1.4" fill={goldStones ? "#f7dc8a" : "#e2e5ea"} stroke={goldStones ? "#a9761a" : "#7f8791"} strokeWidth="0.8" />
        <circle cx="14.4" cy="4.2" r="1.3" fill={goldStones ? "#f7dc8a" : "#e2e5ea"} stroke={goldStones ? "#a9761a" : "#7f8791"} strokeWidth="0.8" />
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

/**
 * Hand out the identity marks. Only rendered for admins and trusted members; the action
 * checks again, because a button is not a permission.
 */
export function BadgeControls({ userId, held }: { userId: string; held: string[] }) {
  const [current, setCurrent] = useState<string[]>(held);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function toggle(id: StaffBadgeId) {
    const on = !current.includes(id);
    const previous = current;
    setCurrent(on ? [...current, id] : current.filter((b) => b !== id));
    setError(null);
    startTransition(async () => {
      const result = await setUserBadge(userId, id, on);
      if (!result.ok) {
        setCurrent(previous);
        setError(result.error);
      } else router.refresh();
    });
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {STAFF_BADGE_IDS.map((id) => {
        const on = current.includes(id);
        return (
          <button
            key={id}
            type="button"
            disabled={pending}
            onClick={() => toggle(id)}
            aria-pressed={on}
            title={STAFF_BADGES[id].description}
            className={`rounded-md border px-2 py-0.5 text-xs font-medium disabled:opacity-60 ${
              on ? "border-accent bg-accent-soft text-accent" : "border-edge text-muted hover:border-accent hover:text-fg"
            }`}
          >
            {STAFF_BADGES[id].adminLabel}
          </button>
        );
      })}
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

/**
 * Change someone's role. Which options appear is the permission rule itself
 * (assignableRoles), so a trusted member sees "user / moderator" and an admin sees the
 * whole ladder below admin.
 */
export function RoleControls({ userId, role, options }: { userId: string; role: Role; options: Role[] }) {
  const [current, setCurrent] = useState(role);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  if (options.length === 0) return null;

  function choose(next: Role) {
    const previous = current;
    setCurrent(next);
    setError(null);
    startTransition(async () => {
      const result = await setUserRole(userId, next);
      if (!result.ok) {
        setCurrent(previous);
        setError(result.error);
      } else router.refresh();
    });
  }

  return (
    <span className="inline-flex items-center gap-2">
      <label className="inline-flex items-center gap-1 text-xs text-muted">
        <span className="sr-only">Role</span>
        <select
          value={current}
          disabled={pending}
          onChange={(e) => choose(e.target.value as Role)}
          className="rounded-md border border-edge bg-card px-1.5 py-0.5 text-xs outline-none focus:border-accent disabled:opacity-60"
        >
          {options.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r] ?? "user"}
            </option>
          ))}
        </select>
      </label>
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
