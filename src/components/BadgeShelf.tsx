"use client";

// Everything an account has earned, and which one it wears. Badges live here on the
// profile; exactly one of them rides along on posts, the way a staff crown does — so a
// byline stays a name and a mark rather than a trophy cabinet.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setDisplayBadge } from "@/lib/actions/auth";
import { isStaffBadge } from "@/lib/badges";

type Badge = { badge: string; label: string; awardedAt: Date };

export function BadgeShelf({ badges, displayBadge, canChoose }: { badges: Badge[]; displayBadge: string | null; canChoose: boolean }) {
  // Identity marks (Analyst, Verified) always show next to a name, so they aren't choices.
  const awards = badges.filter((b) => !isStaffBadge(b.badge));
  const [worn, setWorn] = useState(displayBadge);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  if (awards.length === 0) return null;

  function choose(badge: string) {
    const next = worn === badge ? "" : badge;
    const previous = worn;
    setWorn(next === "" ? null : next);
    setError(null);
    startTransition(async () => {
      const result = await setDisplayBadge(next);
      if (!result.ok) {
        setWorn(previous);
        setError(result.error);
      } else router.refresh();
    });
  }

  return (
    <section className="mb-5">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">Badges</h2>
        {canChoose && <span className="text-xs text-muted">Tap one to wear it next to your name</span>}
      </div>
      <ul className="flex flex-wrap gap-2">
        {awards.map((b) => {
          const on = worn === b.badge;
          const className = `rounded-lg border px-2.5 py-1.5 text-sm ${on ? "border-accent bg-accent-soft text-accent" : "border-edge bg-card text-muted"}`;
          return (
            <li key={b.badge}>
              {canChoose ? (
                <button type="button" disabled={pending} onClick={() => choose(b.badge)} aria-pressed={on} title={`Awarded ${b.awardedAt.toDateString()}`} className={`${className} hover:border-accent disabled:opacity-60`}>
                  {b.label}
                  {on && <span className="ml-1 text-[10px] font-semibold uppercase tracking-wide">worn</span>}
                </button>
              ) : (
                <span title={`Awarded ${b.awardedAt.toDateString()}`} className={className}>
                  {b.label}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
