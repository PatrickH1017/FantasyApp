// Standings, head-to-head records, playoff seeding — all derived from matchup rows,
// nothing stored that could drift (Decision §3). Pure; tested.

export type ScoredMatchup = {
  week: number;
  homeId: string;
  awayId: string;
  homeScore: number | null;
  awayScore: number | null;
  isPlayoff?: boolean;
};

export type Record_ = { wins: number; losses: number; ties: number; pointsFor: number; pointsAgainst: number };

export type Standing = Record_ & { teamId: string; rank: number; streak: string };

const emptyRecord = (): Record_ => ({ wins: 0, losses: 0, ties: 0, pointsFor: 0, pointsAgainst: 0 });

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Only regular-season matchups with both scores in count toward the record. */
function played(m: ScoredMatchup): m is ScoredMatchup & { homeScore: number; awayScore: number } {
  return !m.isPlayoff && m.homeScore !== null && m.awayScore !== null;
}

/**
 * Regular-season standings. Tiebreakers, in order: wins, head-to-head record between the
 * tied teams, points for. The usual defaults; a league-configurable order is future scope.
 */
export function computeStandings(teamIds: string[], matchups: ScoredMatchup[]): Standing[] {
  const records = new Map<string, Record_>(teamIds.map((id) => [id, emptyRecord()]));
  const results = new Map<string, ("W" | "L" | "T")[]>(teamIds.map((id) => [id, []]));

  for (const m of [...matchups].sort((a, b) => a.week - b.week)) {
    if (!played(m)) continue;
    const home = records.get(m.homeId);
    const away = records.get(m.awayId);
    if (!home || !away) continue;
    home.pointsFor += m.homeScore;
    home.pointsAgainst += m.awayScore;
    away.pointsFor += m.awayScore;
    away.pointsAgainst += m.homeScore;
    if (m.homeScore > m.awayScore) {
      home.wins++;
      away.losses++;
      results.get(m.homeId)!.push("W");
      results.get(m.awayId)!.push("L");
    } else if (m.awayScore > m.homeScore) {
      away.wins++;
      home.losses++;
      results.get(m.awayId)!.push("W");
      results.get(m.homeId)!.push("L");
    } else {
      home.ties++;
      away.ties++;
      results.get(m.homeId)!.push("T");
      results.get(m.awayId)!.push("T");
    }
  }

  const winPct = (r: Record_) => {
    const games = r.wins + r.losses + r.ties;
    return games === 0 ? 0 : (r.wins + r.ties / 2) / games;
  };

  // 1. Win percentage (then wins) puts teams into tiers.
  const byPct = [...teamIds].sort((a, b) => {
    const ra = records.get(a)!;
    const rb = records.get(b)!;
    return winPct(rb) - winPct(ra) || rb.wins - ra.wins || a.localeCompare(b);
  });

  // 2. Within a tier, the tiebreak is each team's record against the *whole* tied group,
  //    then points for. Pairwise head-to-head can be circular (A beat B, B beat C, C beat
  //    A), which makes a sort comparator inconsistent; a record-vs-group is a plain number.
  const sorted: string[] = [];
  let i = 0;
  while (i < byPct.length) {
    const ra = records.get(byPct[i])!;
    let j = i + 1;
    while (j < byPct.length) {
      const rb = records.get(byPct[j])!;
      if (winPct(rb) !== winPct(ra) || rb.wins !== ra.wins) break;
      j++;
    }
    const tier = byPct.slice(i, j);
    if (tier.length > 1) {
      const vsGroup = new Map(
        tier.map((id) => {
          const r = emptyRecord();
          for (const other of tier) {
            if (other === id) continue;
            const h = headToHead(matchups.filter(played), id, other);
            r.wins += h.wins;
            r.losses += h.losses;
            r.ties += h.ties;
          }
          return [id, r];
        }),
      );
      tier.sort((a, b) => {
        const ga = vsGroup.get(a)!;
        const gb = vsGroup.get(b)!;
        return winPct(gb) - winPct(ga) || records.get(b)!.pointsFor - records.get(a)!.pointsFor || a.localeCompare(b);
      });
    }
    sorted.push(...tier);
    i = j;
  }

  return sorted.map((teamId, i) => {
    const r = records.get(teamId)!;
    return {
      teamId,
      rank: i + 1,
      wins: r.wins,
      losses: r.losses,
      ties: r.ties,
      pointsFor: round2(r.pointsFor),
      pointsAgainst: round2(r.pointsAgainst),
      streak: streakOf(results.get(teamId)!),
    };
  });
}

/** "W3", "L1", "T1", or "—" before any game. */
export function streakOf(results: ("W" | "L" | "T")[]): string {
  if (results.length === 0) return "—";
  const last = results[results.length - 1];
  let n = 0;
  for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++;
  return `${last}${n}`;
}

/** Team `a`'s record against team `b` (regular season + playoffs). */
export function headToHead(matchups: ScoredMatchup[], a: string, b: string): Record_ {
  const r = emptyRecord();
  for (const m of matchups) {
    if (m.homeScore === null || m.awayScore === null) continue;
    let mine: number, theirs: number;
    if (m.homeId === a && m.awayId === b) [mine, theirs] = [m.homeScore, m.awayScore];
    else if (m.awayId === a && m.homeId === b) [mine, theirs] = [m.awayScore, m.homeScore];
    else continue;
    r.pointsFor += mine;
    r.pointsAgainst += theirs;
    if (mine > theirs) r.wins++;
    else if (mine < theirs) r.losses++;
    else r.ties++;
  }
  r.pointsFor = round2(r.pointsFor);
  r.pointsAgainst = round2(r.pointsAgainst);
  return r;
}

export type PlayoffPairing = { round: number; homeSeed: number; awaySeed: number | null };

/**
 * The bracket a league actually gets: its setting, unless fewer teams showed up — then
 * the biggest supported size that fits (a 4-franchise league set to 6-team playoffs
 * plays a 4-team bracket). Null when there aren't even four teams.
 */
/**
 * Games behind the leader, the baseball way: ((leader W − W) + (L − leader L)) / 2, with a
 * tie counting as half a win and half a loss. "—" for the leader is the caller's label;
 * this returns 0 for them. Pure; tested.
 */
export function gamesBehind(leader: { wins: number; losses: number; ties: number }, team: { wins: number; losses: number; ties: number }): number {
  const lw = leader.wins + leader.ties / 2;
  const ll = leader.losses + leader.ties / 2;
  const w = team.wins + team.ties / 2;
  const l = team.losses + team.ties / 2;
  return Math.max(0, Math.round(((lw - w + (l - ll)) / 2) * 10) / 10);
}

/** "—" for the leader, "1", "1.5", "2" for the rest. */
export function formatGamesBehind(gb: number): string {
  return gb === 0 ? "—" : Number.isInteger(gb) ? String(gb) : gb.toFixed(1);
}

export function effectivePlayoffTeams(playoffTeams: number, teamCount: number): 4 | 6 | 8 | null {
  return ([8, 6, 4] as const).find((n) => n <= playoffTeams && n <= teamCount) ?? null;
}

/**
 * Standard playoff structure for 4 or 6 teams: with 6, seeds 1–2 get a first-round bye
 * (`awaySeed: null`), 3v6 and 4v5 play. Seeds are 1-based standings ranks.
 */
export function seedPlayoffs(playoffTeams: number): PlayoffPairing[] {
  if (playoffTeams === 4) {
    return [
      { round: 1, homeSeed: 1, awaySeed: 4 },
      { round: 1, homeSeed: 2, awaySeed: 3 },
    ];
  }
  if (playoffTeams === 6) {
    return [
      { round: 1, homeSeed: 1, awaySeed: null },
      { round: 1, homeSeed: 2, awaySeed: null },
      { round: 1, homeSeed: 3, awaySeed: 6 },
      { round: 1, homeSeed: 4, awaySeed: 5 },
    ];
  }
  if (playoffTeams === 8) {
    return [
      { round: 1, homeSeed: 1, awaySeed: 8 },
      { round: 1, homeSeed: 4, awaySeed: 5 },
      { round: 1, homeSeed: 2, awaySeed: 7 },
      { round: 1, homeSeed: 3, awaySeed: 6 },
    ];
  }
  throw new Error(`Unsupported playoff size: ${playoffTeams} (use 4, 6 or 8)`);
}

/**
 * After a playoff round: the winners, re-seeded (best remaining seed plays worst), plus
 * any byes joining in. Returns the next round's pairings in seed terms.
 */
export function nextPlayoffRound(
  round: number,
  survivors: number[], // seeds still alive, any order
): PlayoffPairing[] {
  const seeds = [...survivors].sort((a, b) => a - b);
  const out: PlayoffPairing[] = [];
  for (let i = 0; i < Math.floor(seeds.length / 2); i++) {
    out.push({ round: round + 1, homeSeed: seeds[i], awaySeed: seeds[seeds.length - 1 - i] });
  }
  return out;
}

/** Best (highest combined) and closest (smallest margin) games, for the history page. */
export function notableMatchups(matchups: ScoredMatchup[], take = 3) {
  const scored = matchups.filter((m): m is ScoredMatchup & { homeScore: number; awayScore: number } =>
    m.homeScore !== null && m.awayScore !== null,
  );
  const highestScoring = [...scored].sort((a, b) => b.homeScore + b.awayScore - (a.homeScore + a.awayScore)).slice(0, take);
  const closest = [...scored]
    .sort((a, b) => Math.abs(a.homeScore - a.awayScore) - Math.abs(b.homeScore - b.awayScore))
    .slice(0, take);
  const biggestBlowouts = [...scored]
    .sort((a, b) => Math.abs(b.homeScore - b.awayScore) - Math.abs(a.homeScore - a.awayScore))
    .slice(0, take);
  return { highestScoring, closest, biggestBlowouts };
}

// ---------------------------------------------------------------------------------------
// Standings-table extras: who a team plays this week, and how its last game went
// ---------------------------------------------------------------------------------------

export type GameRef = { week: number; homeId: string; awayId: string; homeScore: number | null; awayScore: number | null };

/**
 * "vs Bravo Bunch" / "@ Alpha Dogs" for the week being played (home teams are "vs"),
 * and "W 132.2–112.8 vs Bravo Bunch" for the most recent scored game. Fantasy home/away
 * is nominal — the schedule assigns it — but it reads the way people expect.
 */
export function gameLines(teamId: string, games: GameRef[], nameOf: (id: string) => string, currentWeek: number | null): { next: string | null; last: string | null } {
  const mine = games.filter((g) => g.homeId === teamId || g.awayId === teamId);
  const side = (g: GameRef) => {
    const home = g.homeId === teamId;
    const opp = home ? g.awayId : g.homeId;
    return { home, opp, my: home ? g.homeScore : g.awayScore, their: home ? g.awayScore : g.homeScore };
  };
  let next: string | null = null;
  const upcoming = currentWeek === null ? undefined : mine.find((g) => g.week === currentWeek);
  if (upcoming) {
    const s = side(upcoming);
    next = s.opp === teamId ? "bye" : `${s.home ? "vs" : "@"} ${nameOf(s.opp)}`;
  }
  let last: string | null = null;
  const played = mine.filter((g) => g.homeScore !== null && g.awayScore !== null && g.homeId !== g.awayId).sort((a, b) => b.week - a.week)[0];
  if (played) {
    const s = side(played);
    const result = s.my! > s.their! ? "W" : s.my! < s.their! ? "L" : "T";
    last = `${result} ${s.my!.toFixed(1)}–${s.their!.toFixed(1)} ${s.home ? "vs" : "@"} ${nameOf(s.opp)}`;
  }
  return { next, last };
}
