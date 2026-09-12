// The stand-in for a stats feed: a plausible NFL stat line for one player in one week,
// generated from how good the player is (Sleeper rank) and a seed. Deterministic on
// purpose — the same player has the same week in every league, exactly as real stats
// would — and written to PlayerWeekStat once, then scored per league by its own rules.
// Pure; tested. Everything downstream (lineups, matchups, standings) can't tell the
// difference, which is the point: swap in a real feed and nothing else changes.

import type { StatLine } from "@/lib/fantasy/scoring";

/** A tiny string hash → 32-bit seed (FNV-1a). */
export function seedFrom(...parts: (string | number)[]): number {
  let h = 0x811c9dc5;
  for (const ch of parts.join("|")) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** mulberry32: small, fast, good enough for fake box scores. Returns [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type SimPlayer = { position: string; searchRank: number | null; injuryStatus?: string | null };

/** The only stat-line producers; anyone else on a roster scores nothing. */
export const SIMULATED_POSITIONS = new Set(["QB", "RB", "WR", "TE", "K", "DEF"]);

const OUT = new Set(["IR", "PUP", "Out", "Sus", "NA", "DNR"]);

/**
 * Strength on a 0.35–1.6 scale: rank 1 ≈ 1.6, rank 100 ≈ 1.0, rank 300+ ≈ 0.4. Under
 * half-PPR that lands a top QB/RB around 20–25 a week and a deep bench body near 4.
 */
export function strengthOf(searchRank: number | null): number {
  const rank = searchRank ?? 400;
  return Math.max(0.35, 1.6 - rank / 160);
}

/**
 * One week's counting stats. Ruled-out players produce nothing; everyone else has an
 * ~8% chance of a blank (inactive / bye) and otherwise a line drawn around their
 * strength with a boom-or-bust spread. Callers pass a seed built from player + season +
 * week (see seedFrom) so the line is reproducible.
 */
export function simulateStatLine(player: SimPlayer, seed: number): StatLine {
  if (player.injuryStatus && OUT.has(player.injuryStatus)) return {};
  const rand = seededRandom(seed);
  if (rand() < 0.08) return {};
  const s = strengthOf(player.searchRank);
  // Game-script multiplier: most weeks near 1, some duds, some explosions.
  const swing = 0.55 + rand() * 0.9;
  const m = s * swing;
  const chance = (p: number) => (rand() < Math.min(0.95, p) ? 1 : 0);
  const n = (base: number) => Math.max(0, Math.round(base * m * (0.75 + rand() * 0.5)));

  switch (player.position) {
    case "QB": {
      const passingYards = n(235);
      return {
        passingYards,
        passingTd: chance(0.85 * m) + chance(0.55 * m) + chance(0.3 * m) + chance(0.12 * m),
        interception: chance(0.3) + chance(0.1),
        rushingYards: n(14),
        rushingTd: chance(0.12 * m),
        fumbleLost: chance(0.05),
        twoPointConversion: chance(0.04),
      };
    }
    case "RB": {
      const reception = n(2.6);
      return {
        rushingYards: n(58),
        rushingTd: chance(0.42 * m) + chance(0.15 * m),
        reception,
        receivingYards: Math.round(reception * (6 + rand() * 6)),
        receivingTd: chance(0.08 * m),
        fumbleLost: chance(0.04),
        twoPointConversion: chance(0.03),
      };
    }
    case "WR": {
      const reception = n(4.6);
      return {
        reception,
        receivingYards: Math.round(reception * (9 + rand() * 8)),
        receivingTd: chance(0.38 * m) + chance(0.1 * m),
        rushingYards: chance(0.15) ? n(9) : 0,
        fumbleLost: chance(0.02),
        twoPointConversion: chance(0.03),
      };
    }
    case "TE": {
      const reception = n(3.6);
      return {
        reception,
        receivingYards: Math.round(reception * (8 + rand() * 6)),
        receivingTd: chance(0.3 * m),
        fumbleLost: chance(0.02),
        twoPointConversion: chance(0.03),
      };
    }
    case "K": {
      // ~1.8 FG tries and ~2.3 XPs a game; distance mix from league-wide averages.
      const tries = Math.round(1.8 * (0.5 + rand() * 1.2));
      const line: StatLine = { fgMadeShort: 0, fgMadeMid: 0, fgMadeLong: 0, fgMissed: 0, xpMade: Math.round(2.3 * (0.4 + rand() * 1.4)) };
      for (let i = 0; i < tries; i++) {
        const d = rand();
        const made = rand() < (d < 0.55 ? 0.95 : d < 0.85 ? 0.85 : 0.7);
        if (!made) line.fgMissed!++;
        else if (d < 0.55) line.fgMadeShort!++;
        else if (d < 0.85) line.fgMadeMid!++;
        else line.fgMadeLong!++;
      }
      return line;
    }
    case "DEF": {
      // Defenses have no Sleeper rank, so every unit is average with game-to-game swing.
      const good = rand() < 0.5;
      const pointsAllowed = Math.max(0, Math.round((good ? 14 : 24) + (rand() - 0.5) * 20));
      return {
        sack: chance(0.9) + chance(0.7) + chance(0.5) + chance(0.3),
        defInterception: chance(0.55) + chance(0.2),
        fumbleRecovery: chance(0.45) + chance(0.15),
        defTd: chance(0.12),
        safety: chance(0.03),
        blockedKick: chance(0.05),
        pointsAllowed,
      };
    }
    default:
      return {};
  }
}
