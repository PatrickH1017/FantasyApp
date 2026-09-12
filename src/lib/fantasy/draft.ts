// Draft order and the auto-drafter. Pure; tested.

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
  benchSlots: number;
};

/** Total roster spots a league's construction implies — also the number of draft rounds. */
export function rosterSize(slots: RosterSlots): number {
  return slots.qbSlots + slots.rbSlots + slots.wrSlots + slots.teSlots + slots.flexSlots + slots.benchSlots;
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
const STARTER_KEY: Record<string, keyof RosterSlots> = { QB: "qbSlots", RB: "rbSlots", WR: "wrSlots", TE: "teSlots" };
const FLEX = new Set(["RB", "WR", "TE"]);

/**
 * How many of a position a sensible roster carries at most: starters, plus the flex
 * spots for flex-eligible positions, plus one backup. Keeps the auto-drafter from
 * hoarding quarterbacks.
 */
export function positionCap(position: string, slots: RosterSlots): number {
  const key = STARTER_KEY[position];
  if (!key) return 0;
  return slots[key] + (FLEX.has(position) ? slots.flexSlots : 0) + 1;
}

/**
 * Auto-pick: the best available player (`available` is already in rank order) whose
 * position still has an unfilled *starting* slot; failing that, the best available under
 * the position cap. That's roughly what a sensible human does on autopilot.
 */
export function autoPick(available: Draftable[], taken: Record<string, number>, slots: RosterSlots): Draftable | null {
  const count = (pos: string) => taken[pos] ?? 0;
  const startersUnfilled = (p: Draftable) => {
    const key = STARTER_KEY[p.position];
    return key !== undefined && count(p.position) < slots[key];
  };
  const underCap = (p: Draftable) => count(p.position) < positionCap(p.position, slots);
  return available.find(startersUnfilled) ?? available.find(underCap) ?? available[0] ?? null;
}
