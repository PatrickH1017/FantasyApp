"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toggleRosterPlayer } from "@/lib/actions/roster";
import { ROSTER_MAX } from "@/lib/roster";

type Props = {
  playerId: string;
  onRoster: boolean;
  isSignedIn: boolean;
};

/** "Add to my players" / "Added" toggle for a player page. */
export function RosterButton({ playerId, onRoster, isSignedIn }: Props) {
  const [state, setState] = useState(onRoster);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const pathname = usePathname();

  function click() {
    if (!isSignedIn) {
      router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
      return;
    }
    const previous = state;
    setError(null);
    setState(!state);
    startTransition(async () => {
      const result = await toggleRosterPlayer(playerId);
      if (result.ok) {
        setState(result.onRoster);
      } else {
        setState(previous);
        if (result.error === "unauthorized") {
          router.push(`/welcome?next=${encodeURIComponent(pathname)}`);
        } else if (result.error === "full") {
          setError(`Your list is full (${ROSTER_MAX} players). Drop someone first.`);
        }
      }
    });
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={click}
        disabled={pending}
        aria-pressed={state}
        className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors disabled:opacity-60 ${
          state
            ? "border border-accent bg-accent-soft text-accent hover:border-danger hover:bg-card hover:text-danger"
            : "border border-edge bg-card text-fg hover:border-accent"
        }`}
      >
        {state ? "✓ One of my players" : "+ Add to my players"}
      </button>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
