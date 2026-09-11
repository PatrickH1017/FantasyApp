"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { setLeagueWinnerEligibility } from "@/lib/actions/league-winner";
import { isLeagueWinnerEligible } from "@/lib/league-winner";

type Props = {
  playerId: string;
  preseasonRank: number | null;
  /** The stored override: null = the rule applies. */
  override: boolean | null;
  minRank: number;
};

/**
 * Admin-only, on the player page: override whether this player can be picked as League
 * Winner. The rule is "outside the preseason top N"; this is for the exceptions.
 */
export function LeagueWinnerEligibility({ playerId, preseasonRank, override, minRank }: Props) {
  const [value, setValue] = useState<boolean | null>(override);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const byRule = isLeagueWinnerEligible({ preseasonRank, leagueWinnerEligible: null }, minRank);

  function set(next: boolean | null) {
    const previous = value;
    setError(null);
    setValue(next);
    startTransition(async () => {
      const result = await setLeagueWinnerEligibility(playerId, next);
      if (!result.ok) {
        setValue(previous);
        setError(result.error);
      } else {
        router.refresh();
      }
    });
  }

  const options: { label: string; v: boolean | null }[] = [
    { label: `Rule (${byRule ? "eligible" : "not eligible"})`, v: null },
    { label: "Eligible", v: true },
    { label: "Not eligible", v: false },
  ];

  return (
    <div className="rounded-lg border border-dashed border-accent px-3 py-2 text-xs">
      <div className="mb-1 font-semibold">
        Admin · League Winner eligibility
        <span className="ml-2 font-normal text-muted">
          preseason rank {preseasonRank ?? "—"} · rule: outside top {minRank}
        </span>
      </div>
      <div className="flex flex-wrap gap-1" role="group" aria-label="League Winner eligibility">
        {options.map((o) => (
          <button
            key={String(o.v)}
            type="button"
            onClick={() => set(o.v)}
            disabled={pending}
            aria-pressed={value === o.v}
            className={`rounded-full border px-2.5 py-1 font-medium disabled:opacity-60 ${
              value === o.v ? "border-accent bg-accent text-accent-fg" : "border-edge bg-card text-muted hover:text-fg"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
