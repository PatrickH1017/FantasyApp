"use client";

// Roster moves on a team page: pick up a free agent (dropping someone when the roster is
// full), release a player, and the commissioner's trade panel.

import { useState } from "react";
import { ConfirmButton } from "@/components/ConfirmButton";
import { PlayerChecklist, type RosterPlayer } from "@/components/fantasy/PlayerChecklist";
import { useAction } from "@/components/fantasy/use-action";
import { makeTrade, pickUpFreeAgent, releasePlayer } from "@/lib/actions/fantasy";

const primary = "rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-50";
const quiet = "rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium hover:border-accent disabled:opacity-60";
const select = "rounded-lg border border-edge bg-card px-2 py-1.5 text-sm outline-none focus:border-accent";

export function AddFreeAgentButton({
  leagueId,
  year,
  teamSeasonId,
  player,
  roster,
  full,
}: {
  leagueId: string;
  year: number;
  teamSeasonId: string;
  player: RosterPlayer;
  roster: RosterPlayer[];
  full: boolean;
}) {
  const [drop, setDrop] = useState<string>("");
  const [choosing, setChoosing] = useState(false);
  const { error, pending, run } = useAction();

  if (full && !choosing) {
    return (
      <button type="button" onClick={() => setChoosing(true)} className={quiet}>
        Add…
      </button>
    );
  }
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
      {full && (
        <select value={drop} onChange={(e) => setDrop(e.target.value)} aria-label={`Drop to make room for ${player.name}`} className={select}>
          <option value="">Drop who?</option>
          {roster.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.position})
            </option>
          ))}
        </select>
      )}
      <button
        type="button"
        disabled={pending || (full && !drop)}
        onClick={() => run(() => pickUpFreeAgent(leagueId, year, teamSeasonId, player.id, full ? drop : null), () => setChoosing(false))}
        className={primary}
      >
        {pending ? "…" : "Add"}
      </button>
      {error && (
        <span role="alert" className="basis-full text-right text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

export function ReleaseButton({ leagueId, year, teamSeasonId, player, label = "release" }: { leagueId: string; year: number; teamSeasonId: string; player: RosterPlayer; label?: string }) {
  const { error, pending, run } = useAction();
  return (
    <span className="inline-flex items-center gap-2">
      <ConfirmButton
        question={`Drop ${player.name}?`}
        detail="He goes back to the free-agent pool, where anyone in the league can pick him up."
        confirmLabel="Drop"
        danger
        disabled={pending}
        onConfirm={() => run(() => releasePlayer(leagueId, year, teamSeasonId, player.id))}
        className="rounded-lg border border-edge px-2 py-0.5 text-xs font-medium text-muted hover:border-danger hover:text-danger disabled:opacity-60"
      >
        {pending ? "…" : label}
      </ConfirmButton>
      {error && (
        <span role="alert" className="text-xs text-danger">
          {error}
        </span>
      )}
    </span>
  );
}

export function TradePanel({
  leagueId,
  year,
  seasonId,
  team,
  others,
}: {
  leagueId: string;
  year: number;
  seasonId: string;
  team: { id: string; name: string; players: RosterPlayer[] };
  others: { id: string; name: string; players: RosterPlayer[] }[];
}) {
  const [partnerId, setPartnerId] = useState(others[0]?.id ?? "");
  const [give, setGive] = useState<Set<string>>(new Set());
  const [get, setGet] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<string | null>(null);
  const { error, pending, run } = useAction();
  const partner = others.find((o) => o.id === partnerId);

  const toggle = (set: Set<string>, setter: (s: Set<string>) => void, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setter(next);
    setDone(null);
  };

  if (others.length === 0) return null;
  return (
    <div className="space-y-3">
      <label className="block text-xs text-muted">
        Trade with
        <select
          value={partnerId}
          onChange={(e) => {
            setPartnerId(e.target.value);
            setGet(new Set());
            setDone(null);
          }}
          className={`${select} mt-1 block w-full sm:w-64`}
        >
          {others.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <PlayerChecklist title={`${team.name} gives`} players={team.players} chosen={give} onToggle={(id) => toggle(give, setGive, id)} />
        {partner && <PlayerChecklist title={`${partner.name} gives`} players={partner.players} chosen={get} onToggle={(id) => toggle(get, setGet, id)} />}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending || !partner || (give.size === 0 && get.size === 0)}
          onClick={() =>
            run(
              () => makeTrade(leagueId, year, seasonId, { teamA: team.id, teamB: partnerId, giveA: [...give], giveB: [...get] }),
              () => {
                setGive(new Set());
                setGet(new Set());
                setDone("Trade done.");
              },
            )
          }
          className={primary}
        >
          {pending ? "Trading…" : "Execute trade"}
        </button>
        {error && (
          <span role="alert" className="text-sm text-danger">
            {error}
          </span>
        )}
        {done && <span className="text-sm text-accent">{done}</span>}
      </div>
    </div>
  );
}
