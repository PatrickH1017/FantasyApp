"use client";

// The championship MVP: a line on the champion's page, and — for the commissioner — the
// pick itself. There is no stat line honest enough to compute this from yet, so it's a
// human's call, made once, after the confetti.

import { useState } from "react";
import { useAction } from "@/components/fantasy/use-action";
import { nameSeasonMvp } from "@/lib/actions/fantasy";
import { positionLabel } from "@/lib/fantasy/positions";

type RosterPlayer = { id: string; name: string; position: string };

export function SeasonMvpPicker({
  leagueId,
  year,
  teamSeasonId,
  mvp,
  roster,
}: {
  leagueId: string;
  year: number;
  teamSeasonId: string;
  mvp: RosterPlayer | null;
  roster: RosterPlayer[];
}) {
  const [chosen, setChosen] = useState(mvp?.id ?? "");
  const [done, setDone] = useState<string | null>(null);
  const { error, pending, run } = useAction();

  function choose(playerId: string) {
    const previous = chosen;
    setChosen(playerId);
    setDone(null);
    run(
      () => nameSeasonMvp(leagueId, year, teamSeasonId, playerId === "" ? null : playerId),
      () => setDone(playerId === "" ? "Cleared." : "Saved."),
      () => setChosen(previous),
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-dashed border-accent bg-card p-3">
      <label className="block text-xs font-semibold uppercase tracking-wide text-muted">
        Championship MVP
        <select
          value={chosen}
          disabled={pending}
          onChange={(e) => choose(e.target.value)}
          className="mt-1 block w-full rounded-lg border border-edge bg-card px-2 py-1.5 text-sm font-normal normal-case tracking-normal text-fg outline-none focus:border-accent disabled:opacity-60 sm:w-72"
        >
          <option value="">Nobody yet</option>
          {roster.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {positionLabel(p.position)}
            </option>
          ))}
        </select>
      </label>
      <p className="mt-1 text-[11px] text-muted">
        Your call — it shows on the league&apos;s champions line for good. Only players who finished the season on this roster are listed.
      </p>
      {done && <p className="mt-1 text-xs text-accent">{done}</p>}
      {error && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
