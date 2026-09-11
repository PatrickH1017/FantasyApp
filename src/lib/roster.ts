// Client-safe roster helpers (no database imports).

/** Most players a team can hold. Real rosters are ~15–17; the extra room is for people in two leagues. */
export const ROSTER_MAX = 30;

const POSITION_ORDER: Record<string, number> = { QB: 0, RB: 1, WR: 2, TE: 3 };

type Sortable = { position: string; searchRank: number | null; name: string };

/** Lineup order: QB, RB, WR, TE, then Sleeper rank (unranked last), then name. */
export function sortRoster<T extends Sortable>(players: T[]): T[] {
  return [...players].sort((a, b) => {
    const pos = (POSITION_ORDER[a.position] ?? 9) - (POSITION_ORDER[b.position] ?? 9);
    if (pos !== 0) return pos;
    const ra = a.searchRank ?? Number.POSITIVE_INFINITY;
    const rb = b.searchRank ?? Number.POSITIVE_INFINITY;
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name);
  });
}
