// Waiver order: who is first in line for a free agent. A rolling list, the way ESPN runs
// it — the draft's last picker starts at #1, and a team that picks someone up goes to the
// back. Pure; tested.

/** Opening order: reverse of the draft, so the team that picked last is first in line. */
export function initialWaiverOrder(teamIdsInDraftOrder: string[]): string[] {
  return [...teamIdsInDraftOrder].reverse();
}

/** After a team claims someone, it drops to the back and everyone else moves up. */
export function afterClaim(order: string[], teamId: string): string[] {
  if (!order.includes(teamId)) return [...order, teamId];
  return [...order.filter((id) => id !== teamId), teamId];
}

/** "1st", "2nd", … "11th". */
export function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/** "1st of 10" — what the team page shows. */
export function waiverLabel(priority: number | null, teams: number): string {
  return priority === null ? "—" : `${ordinal(priority)} of ${teams}`;
}
