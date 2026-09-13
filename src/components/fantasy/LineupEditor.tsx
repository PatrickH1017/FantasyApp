"use client";

// One week's lineup, laid out by slot the way ESPN does it: starting slots on top (empty
// ones shown as open), bench below, IR last. Tap "Move" on a player and every place he
// can legally go lights up — a swap with the player there, or an open slot; tap one and
// the move saves straight away. The same rules as the server (lineup.ts) decide what
// lights up, so nothing illegal is ever offered. Once a week is scored the lineup is
// frozen and this is just the box score for one side.

import { Fragment, useMemo, useState, useTransition } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { PlayerPeek } from "@/components/fantasy/PlayerPeek";
import { WeekStatLine } from "@/components/fantasy/WeekStatLine";
import { saveTeamLineup } from "@/lib/actions/fantasy";
import { SLOT_LABELS, isStarterSlot, lineupTotals, slotAccepts, slotCounts, validateLineup, type LineupSlot } from "@/lib/fantasy/lineup";
import { positionLabel } from "@/lib/fantasy/positions";
import type { LineupView, WeekStat } from "@/lib/queries/fantasy";

type Props = { lineup: LineupView; leagueId: string; year: number; canEdit: boolean };
type Player = LineupView["entries"][number]["player"];
type Row = { key: string; slot: LineupSlot; player: Player | null; points: number | null; projected: number | null; stat: WeekStat | null };

const STARTING: LineupSlot[] = ["QB", "RB", "WR", "TE", "FLEX", "K", "DEF"];
const byRank = (a: Player, b: Player) => (a.searchRank ?? 9999) - (b.searchRank ?? 9999);

export function LineupEditor({ lineup, leagueId, year, canEdit }: Props) {
  const [slots, setSlots] = useState<Record<string, LineupSlot>>(() => Object.fromEntries(lineup.entries.map((e) => [e.player.id, e.slot])));
  const [moving, setMoving] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: "idle" | "saving" | "saved" | "error"; message?: string }>({ kind: "idle" });
  const [pending, startTransition] = useTransition();

  const editable = canEdit && !lineup.locked;
  const players = useMemo(() => new Map(lineup.entries.map((e) => [e.player.id, e])), [lineup.entries]);
  const roster = useMemo(() => lineup.entries.map((e) => e.player), [lineup.entries]);
  const counts = slotCounts(lineup.slots);
  const mover = moving ? (players.get(moving)?.player ?? null) : null;
  const moverSlot = moving ? slots[moving] : null;

  // Rows by slot: assigned players (best first), then the open spots that slot still has.
  const rows: Row[] = [];
  const inSlot = (slot: LineupSlot) =>
    roster
      .filter((p) => slots[p.id] === slot)
      .sort(byRank)
      .map((p): Row => ({ key: p.id, slot, player: p, points: players.get(p.id)?.points ?? null, projected: players.get(p.id)?.projected ?? null, stat: players.get(p.id)?.stat ?? null }));
  for (const slot of STARTING) {
    const filled = inSlot(slot);
    rows.push(...filled);
    for (let i = filled.length; i < counts[slot]; i++) rows.push({ key: `${slot}-open-${i}`, slot, player: null, points: null, projected: null, stat: null });
  }
  const bench = inSlot("BN");
  rows.push(...bench);
  // An open bench spot only matters while moving a starter down; the bench has no cap.
  if (mover && moverSlot !== "BN") rows.push({ key: "BN-open", slot: "BN", player: null, points: null, projected: null, stat: null });
  if (lineup.slots.irSlots > 0) {
    const ir = inSlot("IR");
    rows.push(...ir);
    if (editable) for (let i = ir.length; i < counts.IR; i++) rows.push({ key: `IR-open-${i}`, slot: "IR", player: null, points: null, projected: null, stat: null });
  }

  /** Could the moving player land on this row (swapping with whoever is there)? */
  function canLand(row: Row): boolean {
    if (!mover || moverSlot === null || row.player?.id === mover.id) return false;
    if (row.slot === moverSlot) return false; // same kind of slot: nothing would change
    if (!slotAccepts(row.slot, mover)) return false;
    return row.player ? slotAccepts(moverSlot, row.player) : true;
  }

  function land(row: Row) {
    if (!mover || moverSlot === null) return;
    const next = { ...slots, [mover.id]: row.slot };
    if (row.player) next[row.player.id] = moverSlot;
    const assignments = roster.map((p) => ({ playerId: p.id, slot: next[p.id] ?? "BN" }));
    const problem = validateLineup(assignments, roster, lineup.slots);
    if (problem) {
      setStatus({ kind: "error", message: problem });
      setMoving(null);
      return;
    }
    const previous = slots;
    setSlots(next);
    setMoving(null);
    setStatus({ kind: "saving" });
    startTransition(async () => {
      const result = await saveTeamLineup(leagueId, year, lineup.teamSeasonId, lineup.week, assignments);
      if (result.ok) setStatus({ kind: "saved" });
      else {
        setSlots(previous);
        setStatus({ kind: "error", message: result.error });
      }
    });
  }

  // Stored points once the week is scored; before that, whatever the stat lines say so far.
  const scoring = rows.filter((r) => r.player).map((r) => ({ slot: r.slot, points: r.points ?? r.stat?.points ?? null }));
  const totals = scoring.some((r) => r.points !== null) ? lineupTotals(scoring) : null;
  // Projected totals — null until a projections feed exists, but the rows are already here.
  const projectedFor = (starters: boolean) => {
    const picked = rows.filter((r) => r.player && isStarterSlot(r.slot) === starters && r.projected != null);
    return picked.length > 0 ? Math.round(picked.reduce((a, r) => a + r.projected!, 0) * 100) / 100 : null;
  };
  const projectedTotal = projectedFor(true);
  const projectedBench = projectedFor(false);
  // Where the total lines go: under the starters, and under the bench. IR sits below both,
  // so a roster with an IR slot puts each total above it rather than at the very bottom.
  const firstBench = rows.findIndex((r) => r.slot === "BN");
  const firstIr = rows.findIndex((r) => r.slot === "IR");
  const startersTotalAt = firstBench >= 0 ? firstBench : firstIr;
  const benchTotalAt = firstBench >= 0 ? firstIr : null;

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
        {mover ? (
          <span className="text-fg">
            Moving <span className="font-semibold">{mover.name}</span> — tap where he goes, or{" "}
            <button type="button" onClick={() => setMoving(null)} className="text-accent underline-offset-2 hover:underline">
              cancel
            </button>
          </span>
        ) : editable ? (
          <span>Tap Move on a player, then the spot he goes to. Changes save as you make them.</span>
        ) : null}
        <span className="ml-auto">
          {lineup.locked ? "Scored — final" : status.kind === "saving" ? "Saving…" : status.kind === "saved" ? "Saved ✓" : lineup.saved ? "Saved" : "Default lineup"}
        </span>
      </div>

      <ul className="divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
        {/* Column header, so the two number columns are readable before anything fills them. */}
        <li className="flex items-center gap-3 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
          <span className="w-12 shrink-0">Slot</span>
          <span className="min-w-0 flex-1">Player</span>
          <span className="w-14 shrink-0 text-right">Proj</span>
          <span className="w-14 shrink-0 text-right">Pts</span>
        </li>
        {rows.map((row, i) => {
          const starter = isStarterSlot(row.slot);
          // Scored week: the stored points. Otherwise the live line — dashes until he plays.
          const points = row.points ?? row.stat?.points ?? null;
          const startsBench = row.slot === "BN" && (i === 0 || rows[i - 1].slot !== "BN");
          const startsIr = row.slot === "IR" && (i === 0 || rows[i - 1].slot !== "IR");
          const target = canLand(row);
          const isMover = row.player?.id === moving;
          const dimmed = mover !== null && !target && !isMover;
          return (
            <Fragment key={row.key}>
            {i === startersTotalAt && <TotalRow label="Total" projected={projectedTotal} points={totals?.starters ?? null} strong />}
            {benchTotalAt !== null && i === benchTotalAt && <TotalRow label="Bench total" projected={projectedBench} points={totals?.bench ?? null} />}
            <li
              className={`flex items-center gap-3 px-3 py-2 transition-colors ${starter ? "" : "bg-hover/40"} ${startsBench || startsIr ? "border-t-2 border-edge" : ""} ${
                target ? "bg-accent-soft/40" : ""
              } ${dimmed ? "opacity-40" : ""}`}
            >
              <span className={`w-12 shrink-0 text-xs font-semibold ${starter ? "" : "text-muted"}`}>{SLOT_LABELS[row.slot]}</span>
              {row.player ? (
                <>
                  <PlayerAvatar name={row.player.name} photoUrl={row.player.photoUrl} size={32} injuryStatus={row.player.injuryStatus} />
                  <div className="min-w-0 flex-1">
                    <PlayerPeek playerId={row.player.id} scoring={lineup.scoring} className={`block truncate text-sm font-medium hover:underline ${starter ? "" : "text-muted"}`}>
                      {row.player.name}
                    </PlayerPeek>
                    <div className="text-xs text-muted">
                      {positionLabel(row.player.position)} · {row.player.team ?? "FA"}
                      {row.player.injuryStatus && ` · ${row.player.injuryStatus}`}
                    </div>
                    <WeekStatLine stat={row.stat} week={lineup.week} />
                  </div>
                </>
              ) : (
                <span className="flex-1 text-sm italic text-muted">Open</span>
              )}
              {editable && !mover && row.player && (
                <button type="button" disabled={pending} onClick={() => setMoving(row.player!.id)} className={quiet}>
                  Move
                </button>
              )}
              {editable && mover && isMover && (
                <button type="button" onClick={() => setMoving(null)} className={quiet}>
                  Cancel
                </button>
              )}
              {editable && mover && target && (
                <button type="button" disabled={pending} onClick={() => land(row)} className={primary}>
                  {row.player ? "Swap" : "Here"}
                </button>
              )}
              {/* Projected, then actual. Projections need a feed we don't pay for yet, so the
                  column is here and empty — the layout won't move when it arrives. */}
              <span className="w-14 shrink-0 text-right text-sm tabular-nums text-muted">{row.projected != null ? row.projected.toFixed(1) : "—"}</span>
              <span className={`w-14 shrink-0 text-right text-sm tabular-nums ${points === null ? "text-muted" : starter ? "font-semibold" : "text-muted"}`}>
                {points === null ? "—" : points.toFixed(1)}
              </span>
            </li>
            </Fragment>
          );
        })}
        {/* Nothing below the starters (no bench, no IR) — the total closes the table. */}
        {startersTotalAt < 0 && rows.length > 0 && <TotalRow label="Total" projected={projectedTotal} points={totals?.starters ?? null} strong />}
        {benchTotalAt === -1 && <TotalRow label="Bench total" projected={projectedBench} points={totals?.bench ?? null} />}
        {rows.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">No players on the roster.</li>}
      </ul>
      {status.kind === "error" && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {status.message}
        </p>
      )}
    </div>
  );
}

/**
 * A totals line inside the table, under the group it sums — the way ESPN closes the
 * starters and then the bench. Dashes until someone has played, so the row is in the same
 * place all week instead of appearing halfway through a Sunday.
 */
function TotalRow({ label, projected, points, strong = false }: { label: string; projected: number | null; points: number | null; strong?: boolean }) {
  return (
    <li className={`flex items-center gap-3 border-t-2 border-edge px-3 py-2 ${strong ? "bg-hover/60" : "bg-hover/30"}`}>
      <span className="w-12 shrink-0" />
      <span className={`min-w-0 flex-1 text-[11px] font-semibold uppercase tracking-wide ${strong ? "text-fg" : "text-muted"}`}>{label}</span>
      <span className="w-14 shrink-0 text-right text-sm tabular-nums text-muted">{projected === null ? "—" : projected.toFixed(1)}</span>
      <span className={`w-14 shrink-0 text-right text-sm tabular-nums ${strong ? "font-bold" : "text-muted"}`}>{points === null ? "—" : points.toFixed(1)}</span>
    </li>
  );
}

const quiet = "shrink-0 rounded-lg border border-edge bg-card px-3 py-1.5 text-xs font-medium hover:border-accent disabled:opacity-60";
const primary = "shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-fg hover:opacity-90 disabled:opacity-60";
