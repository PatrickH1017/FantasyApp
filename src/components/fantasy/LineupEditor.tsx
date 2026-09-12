"use client";

// One week's lineup: each rostered player with a slot picker. Validation runs as you
// change things (the same rules the server enforces) and Save writes the week. Once a
// week is scored the lineup is frozen and this just shows the box score for one side.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { saveTeamLineup } from "@/lib/actions/fantasy";
import {
  LINEUP_SLOTS,
  SLOT_LABELS,
  isStarterSlot,
  lineupTotals,
  slotAccepts,
  slotCounts,
  sortLineup,
  validateLineup,
  type LineupSlot,
} from "@/lib/fantasy/lineup";
import type { LineupView } from "@/lib/queries/fantasy";

type Props = { lineup: LineupView; leagueId: string; year: number; canEdit: boolean };

export function LineupEditor({ lineup, leagueId, year, canEdit }: Props) {
  const [slots, setSlots] = useState<Record<string, LineupSlot>>(() => Object.fromEntries(lineup.entries.map((e) => [e.player.id, e.slot])));
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const roster = useMemo(() => lineup.entries.map((e) => ({ ...e.player, entry: e })), [lineup.entries]);
  const assignments = useMemo(() => roster.map((p) => ({ playerId: p.id, slot: slots[p.id] ?? "BN" })), [roster, slots]);
  const problem = useMemo(() => validateLineup(assignments, roster, lineup.slots), [assignments, roster, lineup.slots]);
  const counts = slotCounts(lineup.slots);
  const used: Partial<Record<LineupSlot, number>> = {};
  for (const a of assignments) used[a.slot] = (used[a.slot] ?? 0) + 1;

  const rows = sortLineup(roster.map((p) => ({ slot: slots[p.id] ?? "BN", player: p, points: p.entry.points })));
  const editable = canEdit && !lineup.locked;
  const totals = lineup.locked ? lineupTotals(rows) : null;

  function save() {
    setMessage(null);
    startTransition(async () => {
      const result = await saveTeamLineup(leagueId, year, lineup.teamSeasonId, lineup.week, assignments);
      if (!result.ok) setMessage(result.error);
      else {
        setDirty(false);
        setMessage("Lineup saved.");
        router.refresh();
      }
    });
  }

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {(["QB", "RB", "WR", "TE", "FLEX"] as const).map((slot) => (
          <span key={slot} className={(used[slot] ?? 0) > counts[slot] ? "text-danger" : ""}>
            {slot} {used[slot] ?? 0}/{counts[slot]}
          </span>
        ))}
        {lineup.slots.irSlots > 0 && (
          <span>
            IR {used.IR ?? 0}/{counts.IR}
          </span>
        )}
        {lineup.locked ? <span className="ml-auto">Scored — final</span> : lineup.saved ? <span className="ml-auto">Saved</span> : <span className="ml-auto">Default lineup (not saved yet)</span>}
      </div>

      <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
        {rows.map((row, i) => {
          const p = row.player;
          const starter = isStarterSlot(row.slot);
          const firstBench = !starter && (i === 0 || isStarterSlot(rows[i - 1].slot));
          return (
            <li key={p.id} className={`flex items-center gap-3 px-3 py-2 ${starter ? "" : "bg-hover/40"} ${firstBench ? "border-t-2 border-edge" : ""}`}>
              {editable ? (
                <select
                  value={row.slot}
                  aria-label={`Slot for ${p.name}`}
                  onChange={(e) => {
                    setSlots({ ...slots, [p.id]: e.target.value as LineupSlot });
                    setDirty(true);
                    setMessage(null);
                  }}
                  className="w-20 shrink-0 rounded-lg border border-edge bg-card px-2 py-1 text-xs font-semibold outline-none focus:border-accent"
                >
                  {LINEUP_SLOTS.filter((slot) => slotAccepts(slot, p) && (slot !== "IR" || lineup.slots.irSlots > 0)).map((slot) => (
                    <option key={slot} value={slot}>
                      {SLOT_LABELS[slot]}
                    </option>
                  ))}
                </select>
              ) : (
                <span className={`w-14 shrink-0 text-xs font-semibold ${starter ? "" : "text-muted"}`}>{SLOT_LABELS[row.slot]}</span>
              )}
              <PlayerAvatar name={p.name} photoUrl={p.photoUrl} size={32} injuryStatus={p.injuryStatus} />
              <div className="min-w-0 flex-1">
                <Link href={`/players/${p.id}`} className={`block truncate text-sm font-medium hover:underline ${starter ? "" : "text-muted"}`}>
                  {p.name}
                </Link>
                <div className="text-xs text-muted">
                  {p.position} · {p.team ?? "FA"}
                  {p.injuryStatus && ` · ${p.injuryStatus}`}
                </div>
              </div>
              {lineup.locked && <span className={`w-12 text-right text-sm tabular-nums ${starter ? "font-semibold" : "text-muted"}`}>{(row.points ?? 0).toFixed(1)}</span>}
            </li>
          );
        })}
        {rows.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">No players on the roster.</li>}
      </ul>

      {totals && (
        <p className="mt-2 text-right text-sm">
          <span className="font-semibold tabular-nums">{totals.starters.toFixed(1)}</span> <span className="text-muted">starters</span>
          <span className="ml-3 text-muted tabular-nums">{totals.bench.toFixed(1)} on the bench</span>
        </p>
      )}

      {editable && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={pending || problem !== null || (!dirty && lineup.saved)}
            onClick={save}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-fg hover:opacity-90 disabled:opacity-50"
          >
            {pending ? "Saving…" : `Save week ${lineup.week} lineup`}
          </button>
          {problem ? (
            <span role="alert" className="text-sm text-danger">
              {problem}
            </span>
          ) : (
            message && <span className={`text-sm ${message.endsWith("saved.") ? "text-accent" : "text-danger"}`}>{message}</span>
          )}
        </div>
      )}
    </div>
  );
}
