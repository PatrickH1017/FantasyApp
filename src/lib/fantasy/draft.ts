// Draft order and the auto-drafter. Pure; tested.

import { isLatePosition } from "@/lib/fantasy/positions";

export type DraftSlot = { round: number; pickNumber: number; teamSeasonId: string };

/**
 * Snake order: round 1 goes 1→N, round 2 goes N→1, and so on. `order` is the round-1
 * order (draft positions 1..N). pickNumber is overall (1-based).
 */
export function snakeOrder(order: string[], rounds: number): DraftSlot[] {
  const slots: DraftSlot[] = [];
  let pickNumber = 1;
  for (let round = 1; round <= rounds; round++) {
    const seq = round % 2 === 1 ? order : [...order].reverse();
    for (const teamSeasonId of seq) slots.push({ round, pickNumber: pickNumber++, teamSeasonId });
  }
  return slots;
}

export type RosterSlots = {
  qbSlots: number;
  rbSlots: number;
  wrSlots: number;
  teSlots: number;
  flexSlots: number;
  kSlots: number;
  defSlots: number;
  benchSlots: number;
};

/** Total roster spots a league's construction implies — also the number of draft rounds. */
export function rosterSize(slots: RosterSlots): number {
  return slots.qbSlots + slots.rbSlots + slots.wrSlots + slots.teSlots + slots.flexSlots + slots.kSlots + slots.defSlots + slots.benchSlots;
}

/** Fisher–Yates with an injectable RNG so draft lotteries are testable. */
export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export type Draftable = { id: string; position: string };
const STARTER_KEY: Record<string, keyof RosterSlots> = { QB: "qbSlots", RB: "rbSlots", WR: "wrSlots", TE: "teSlots", K: "kSlots", DEF: "defSlots" };
const FLEX = new Set(["RB", "WR", "TE"]);

/**
 * How many of a position a sensible roster carries at most: starters, plus the flex
 * spots for flex-eligible positions, plus one backup (none for a kicker or defense —
 * nobody benches a second one). Keeps the auto-drafter from hoarding quarterbacks.
 */
export function positionCap(position: string, slots: RosterSlots): number {
  const key = STARTER_KEY[position];
  if (!key) return 0;
  return slots[key] + (FLEX.has(position) ? slots.flexSlots : 0) + (isLatePosition(position) ? 0 : 1);
}

/**
 * Auto-pick: the best available player (`available` is already in rank order) whose
 * position still has an unfilled *starting* slot; failing that, the best available under
 * the position cap. That's roughly what a sensible human does on autopilot — including
 * leaving the kicker and defense for the last picks: they're only taken once the team
 * has exactly as many picks left as K/DEF slots to fill (`picksLeft`), or when nothing
 * else is worth a roster spot.
 */
export function autoPick(available: Draftable[], taken: Record<string, number>, slots: RosterSlots, picksLeft = Number.POSITIVE_INFINITY): Draftable | null {
  const count = (pos: string) => taken[pos] ?? 0;
  const startersUnfilled = (p: Draftable) => {
    const key = STARTER_KEY[p.position];
    return key !== undefined && count(p.position) < slots[key];
  };
  const underCap = (p: Draftable) => count(p.position) < positionCap(p.position, slots);
  const lateOpen = ["K", "DEF"].filter((pos) => startersUnfilled({ id: "", position: pos })).length;
  const late = available.filter((p) => isLatePosition(p.position) && startersUnfilled(p));
  if (picksLeft <= lateOpen) return late[0] ?? available[0] ?? null;
  const skill = available.filter((p) => !isLatePosition(p.position));
  // Last resort is anyone at all: returning null would end the draft for everybody.
  return skill.find(startersUnfilled) ?? skill.find(underCap) ?? late[0] ?? skill[0] ?? available[0] ?? null;
}
