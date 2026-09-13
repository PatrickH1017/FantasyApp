// Weekly lineups: which slot each rostered player sits in, the default lineup when an
// owner hasn't set one, and the rules a submitted lineup must satisfy. Pure; tested.

import type { RosterSlots } from "@/lib/fantasy/draft";

export const LINEUP_SLOTS = ["QB", "RB", "WR", "TE", "FLEX", "K", "DEF", "BN", "IR"] as const;
export type LineupSlot = (typeof LINEUP_SLOTS)[number];

export const SLOT_LABELS: Record<LineupSlot, string> = {
  QB: "QB",
  RB: "RB",
  WR: "WR",
  TE: "TE",
  FLEX: "FLEX",
  K: "K",
  DEF: "D/ST",
  BN: "Bench",
  IR: "IR",
};

export function isLineupSlot(value: unknown): value is LineupSlot {
  return typeof value === "string" && (LINEUP_SLOTS as readonly string[]).includes(value);
}

/** Starters score; bench and IR don't. */
export function isStarterSlot(slot: LineupSlot): boolean {
  return slot !== "BN" && slot !== "IR";
}

export type LineupPlayer = { id: string; position: string; searchRank: number | null; injuryStatus: string | null };
export type Assignment = { playerId: string; slot: LineupSlot };

export type LineupSlots = RosterSlots & { irSlots: number };

const FLEX_ELIGIBLE = new Set(["RB", "WR", "TE"]);
/** Sleeper designations that mean "not playing this week" — the only ones IR takes. */
const IR_ELIGIBLE = new Set(["IR", "PUP", "Out", "Sus", "NA", "DNR"]);

/** How many of each slot the league starts. */
export function slotCounts(slots: LineupSlots): Record<LineupSlot, number> {
  return { QB: slots.qbSlots, RB: slots.rbSlots, WR: slots.wrSlots, TE: slots.teSlots, FLEX: slots.flexSlots, K: slots.kSlots, DEF: slots.defSlots, BN: Number.POSITIVE_INFINITY, IR: slots.irSlots };
}

/** Can this player sit in this slot at all (ignoring how many are already there)? */
export function slotAccepts(slot: LineupSlot, player: { position: string; injuryStatus: string | null }): boolean {
  switch (slot) {
    case "BN":
      return true;
    case "FLEX":
      return FLEX_ELIGIBLE.has(player.position);
    case "IR":
      return player.injuryStatus !== null && IR_ELIGIBLE.has(player.injuryStatus);
    default:
      return player.position === slot;
  }
}

const byRank = (a: { searchRank: number | null }, b: { searchRank: number | null }) => (a.searchRank ?? 9999) - (b.searchRank ?? 9999);

/**
 * The lineup an owner gets without lifting a finger: best available by Sleeper rank in
 * each starting slot, FLEX from whoever's left among RB/WR/TE, everyone else on the
 * bench. Players ruled out sit; IR stays empty (that's a deliberate move, not a default).
 */
export function defaultLineup(roster: LineupPlayer[], slots: LineupSlots): Assignment[] {
  const counts = slotCounts(slots);
  const healthy = roster.filter((p) => !(p.injuryStatus && IR_ELIGIBLE.has(p.injuryStatus))).sort(byRank);
  const placed = new Map<string, LineupSlot>();
  for (const slot of ["QB", "RB", "WR", "TE", "K", "DEF"] as const) {
    for (const p of healthy.filter((p) => p.position === slot).slice(0, counts[slot])) placed.set(p.id, slot);
  }
  const flexPool = healthy.filter((p) => !placed.has(p.id) && FLEX_ELIGIBLE.has(p.position));
  for (const p of flexPool.slice(0, counts.FLEX)) placed.set(p.id, "FLEX");
  return roster.map((p) => ({ playerId: p.id, slot: placed.get(p.id) ?? "BN" }));
}

/**
 * The best lineup available, by whatever the week can be judged on: fill each fixed slot
 * with the highest-valued player at that position, then FLEX from the best of whoever is
 * left among RB/WR/TE, everyone else benched. That order is optimal here because the
 * position slots are exclusive and FLEX takes a superset of them — nobody the FLEX wants
 * could have scored more in a slot it was passed over for.
 *
 * The caller decides what a player is worth (projected points when a feed exists, the
 * week's real points once games are in, otherwise Sleeper's rank); ties go to the better
 * rank. Anyone already on IR stays there — moving a player off IR is a decision, not an
 * optimisation.
 */
export function bestLineup(
  roster: LineupPlayer[],
  slots: LineupSlots,
  value: (player: LineupPlayer) => number,
  keepOnIr: ReadonlySet<string> = new Set(),
): Assignment[] {
  const counts = slotCounts(slots);
  const ranked = roster.filter((p) => !keepOnIr.has(p.id)).sort((x, y) => value(y) - value(x) || byRank(x, y));
  const placed = new Map<string, LineupSlot>();
  for (const slot of ["QB", "RB", "WR", "TE", "K", "DEF"] as const) {
    for (const p of ranked.filter((p) => p.position === slot).slice(0, counts[slot])) placed.set(p.id, slot);
  }
  for (const p of ranked.filter((p) => !placed.has(p.id) && FLEX_ELIGIBLE.has(p.position)).slice(0, counts.FLEX)) {
    placed.set(p.id, "FLEX");
  }
  return roster.map((p) => ({ playerId: p.id, slot: keepOnIr.has(p.id) ? ("IR" as LineupSlot) : (placed.get(p.id) ?? "BN") }));
}

/**
 * Why a submitted lineup can't be saved, or null if it can. Every rostered player must
 * appear exactly once, each slot only takes eligible players, and no slot is over its
 * count. Under-filled starting slots are allowed (a short roster, a bye week) — they
 * just score zero.
 */
export function validateLineup(assignments: Assignment[], roster: LineupPlayer[], slots: LineupSlots): string | null {
  const counts = slotCounts(slots);
  const players = new Map(roster.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const used: Partial<Record<LineupSlot, number>> = {};
  for (const a of assignments) {
    const p = players.get(a.playerId);
    if (!p) return "That player isn't on this roster.";
    if (seen.has(a.playerId)) return "A player is listed twice.";
    seen.add(a.playerId);
    if (!slotAccepts(a.slot, p)) {
      if (a.slot === "IR") return "Only a player ruled out (Out, IR, PUP) can go on IR.";
      return `A ${p.position} can't start at ${SLOT_LABELS[a.slot]}.`;
    }
    used[a.slot] = (used[a.slot] ?? 0) + 1;
    if (used[a.slot]! > counts[a.slot]) return `Too many players at ${SLOT_LABELS[a.slot]} (max ${counts[a.slot]}).`;
  }
  if (seen.size !== roster.length) return "Every rostered player needs a slot.";
  return null;
}

/** Starter and bench totals for a scored lineup. */
export function lineupTotals(entries: { slot: LineupSlot; points: number | null }[]): { starters: number; bench: number } {
  let starters = 0;
  let bench = 0;
  for (const e of entries) {
    if (isStarterSlot(e.slot)) starters += e.points ?? 0;
    else bench += e.points ?? 0;
  }
  return { starters: Math.round(starters * 100) / 100, bench: Math.round(bench * 100) / 100 };
}

/** Display order: starters in slot order, then bench, then IR; rank within a slot. */
export function sortLineup<T extends { slot: LineupSlot; player: { searchRank: number | null } }>(entries: T[]): T[] {
  const order = new Map(LINEUP_SLOTS.map((s, i) => [s, i]));
  return [...entries].sort((a, b) => order.get(a.slot)! - order.get(b.slot)! || byRank(a.player, b.player));
}
