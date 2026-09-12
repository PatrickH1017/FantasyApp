// Regular-season schedule generation. Pure; tested.

export type ScheduledMatchup = { week: number; homeId: string; awayId: string };

/**
 * Round-robin via the circle method: every team plays every other once per cycle, home
 * and away alternating, cycling again until `weeks` are filled. An odd number of teams
 * gets one bye per week (the team paired with the placeholder simply has no matchup).
 */
export function roundRobin(teamIds: string[], weeks: number): ScheduledMatchup[] {
  if (teamIds.length < 2) return [];
  const ids: (string | null)[] = [...teamIds];
  if (ids.length % 2 === 1) ids.push(null); // bye
  const n = ids.length;
  const rounds = n - 1;
  const out: ScheduledMatchup[] = [];

  for (let week = 1; week <= weeks; week++) {
    const r = (week - 1) % rounds;
    // Fix ids[0]; rotate the rest by r positions.
    const rest = ids.slice(1);
    const rotated = [...rest.slice(rest.length - r), ...rest.slice(0, rest.length - r)];
    const lineup = [ids[0], ...rotated];
    for (let i = 0; i < n / 2; i++) {
      const a = lineup[i];
      const b = lineup[n - 1 - i];
      if (a === null || b === null) continue;
      // Alternate home/away each cycle so a rematch flips the venue.
      const cycle = Math.floor((week - 1) / rounds);
      const flip = (i + cycle) % 2 === 1;
      out.push({ week, homeId: flip ? b : a, awayId: flip ? a : b });
    }
  }
  return out;
}
