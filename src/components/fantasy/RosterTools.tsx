"use client";

// Two small tools that sit above the week switcher on a roster: set the best lineup the
// week allows, and — once the season is late enough to mean something — the playoff answer,
// hidden behind a tap.

import { useState } from "react";
import { useAction } from "@/components/fantasy/use-action";
import { saveTeamLineup } from "@/lib/actions/fantasy";
import { bestLineup, type LineupPlayer } from "@/lib/fantasy/lineup";
import type { LineupView, PlayoffLine } from "@/lib/queries/fantasy";

/**
 * Sets the best lineup available. What "best" means depends on what the week knows:
 * projected points when a feed exists, the week's real points once games are in, and
 * failing both, Sleeper's rank — the same order the button's tooltip spells out, so nobody
 * thinks a number was invented for them.
 */
export function BestLineupButton({ lineup, leagueId, year }: { lineup: LineupView; leagueId: string; year: number }) {
  const [done, setDone] = useState<string | null>(null);
  const { error, pending, run } = useAction();

  const hasProjections = lineup.entries.some((e) => e.projected !== null);
  const hasPoints = lineup.entries.some((e) => e.points !== null || e.stat?.points != null);
  const basis = hasProjections ? "projected points" : hasPoints ? "this week's points so far" : "Sleeper's rank";

  function apply() {
    const value = new Map(
      lineup.entries.map((e) => [
        e.player.id,
        hasProjections ? (e.projected ?? -1) : hasPoints ? (e.points ?? e.stat?.points ?? -1) : -(e.player.searchRank ?? 9999),
      ]),
    );
    const roster: LineupPlayer[] = lineup.entries.map((e) => ({
      id: e.player.id,
      position: e.player.position,
      searchRank: e.player.searchRank,
      injuryStatus: e.player.injuryStatus,
    }));
    // Whoever the manager has parked on IR stays there; this is a lineup tool, not a nurse.
    const onIr = new Set(lineup.entries.filter((e) => e.slot === "IR").map((e) => e.player.id));
    const assignments = bestLineup(roster, lineup.slots, (p) => value.get(p.id) ?? 0, onIr);
    const changed = assignments.filter((a) => lineup.entries.find((e) => e.player.id === a.playerId)?.slot !== a.slot).length;
    setDone(null);
    run(
      () => saveTeamLineup(leagueId, year, lineup.teamSeasonId, lineup.week, assignments),
      () => setDone(changed === 0 ? "Already the best you've got." : `Set — ${changed} ${changed === 1 ? "move" : "moves"}.`),
    );
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={apply}
        disabled={pending}
        title={`Starts your best by ${basis}, benches the rest, and leaves IR alone.`}
        className="rounded-lg border border-edge bg-card px-3 py-2 text-sm font-medium hover:border-accent disabled:opacity-60"
      >
        {pending ? "Setting…" : "⚡ Best lineup"}
      </button>
      {done && <span className="text-xs text-accent">{done}</span>}
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

/**
 * "Playoffs: ?" — one tap to find out whether you'd be in if the season ended today. The
 * answer is hidden on purpose: it's the question everyone asks in November and nobody wants
 * spoiled by a glance at their own roster page.
 */
export function PlayoffPeek({ line }: { line: PlayoffLine }) {
  const [shown, setShown] = useState(false);
  return (
    <span className="inline-flex items-center gap-2 rounded-lg border border-edge bg-card px-3 py-2 text-sm">
      <span className="font-medium text-muted">Playoffs:</span>
      {/* The same control both ways: tap to find out, tap again to put it back. */}
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-expanded={shown}
        aria-label={shown ? "Hide the playoff answer" : "Show whether you are in the playoff spots"}
        className="rounded-md px-2 py-0.5 text-xs font-semibold hover:bg-hover"
      >
        {shown ? (
          <span className={`inline-flex items-center gap-1.5 ${line.inPlayoffs ? "text-accent" : "text-danger"}`}>
            <span aria-hidden="true">{line.inPlayoffs ? "✅" : "❌"}</span>
            <span className="font-normal text-muted">
              {line.seed} of {line.teams} · {line.spots} spots
            </span>
          </span>
        ) : (
          <span className="text-accent">reveal</span>
        )}
      </button>
    </span>
  );
}
