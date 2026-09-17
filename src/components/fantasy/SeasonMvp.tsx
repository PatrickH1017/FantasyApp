"use client";

// A team's season MVP: a line on the team's page, and — for its manager (or the
// commissioner) — the pick itself. Every team's season gets one, not just the champion's
// (DESIGN_NOTES §11). It is a human's call about who carried the team, not a stat line.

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
  champion = false,
}: {
  leagueId: string;
  year: number;
  teamSeasonId: string;
  mvp: RosterPlayer | null;
  roster: RosterPlayer[];
  /** The champion's is the Championship MVP; everyone else's is the Season MVP. */
  champion?: boolean;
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
        {champion ? "Championship MVP" : "Season MVP"}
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
        Your call — the player who carried this team. It shows in the franchise&apos;s history for good. Only players who finished the season on this roster are listed.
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
