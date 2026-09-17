"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toggleRosterPlayer } from "@/lib/actions/roster";
import { ROSTER_MAX } from "@/lib/roster";

type Props = {
  playerId: string;
  onRoster: boolean;
  isSignedIn: boolean;
  /** "sm" is the compact pill for a list row (search results); "md" the player page's button. */
  size?: "sm" | "md";
};

/**
 * "+ Add" / "✓ Added" for the free watchlist — "your players" (Decision §4) — usable inside a list
 * row: optimistic, toggles in place, and never navigates on success — the point of having
 * it in search results is skipping the trip to the profile (DESIGN_NOTES §11). Signed-out
 * visitors are sent to sign in, the same fallback RosterButton has. A full team shows
 * "Full" for a moment instead of an error line there is no room for.
 */
export function RosterToggle({ playerId, onRoster, isSignedIn, size = "sm" }: Props) {
  const [state, setState] = useState(onRoster);
  const [full, setFull] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!full) return;
    const id = setTimeout(() => setFull(false), 3000);
    return () => clearTimeout(id);
  }, [full]);

  function click() {
    if (!isSignedIn) {
      router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      return;
    }
    const previous = state;
    setState(!state);
    startTransition(async () => {
      const result = await toggleRosterPlayer(playerId);
      if (result.ok) setState(result.onRoster);
      else {
        setState(previous);
        if (result.error === "unauthorized") router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
        else if (result.error === "full") setFull(true);
      }
    });
  }

  const pad = size === "sm" ? "px-2 py-0.5 text-xs" : "px-3 py-1.5 text-sm";
  return (
    <button
      type="button"
      onClick={click}
      disabled={pending}
      aria-pressed={state}
      aria-label={state ? "Remove from my players" : "Add to my players"}
      title={full ? `Your list is full (${ROSTER_MAX} players). Drop someone first.` : state ? "One of your players — click to remove" : "Add to my players"}
      className={`shrink-0 whitespace-nowrap rounded-full border font-medium transition-colors disabled:opacity-60 ${pad} ${
        full
          ? "border-danger text-danger"
          : state
            ? "border-accent bg-accent-soft text-accent hover:border-danger hover:bg-card hover:text-danger"
            : "border-edge bg-card text-fg hover:border-accent"
      }`}
    >
      {full ? "Full" : state ? "✓ Added" : "+ Add"}
    </button>
  );
}
