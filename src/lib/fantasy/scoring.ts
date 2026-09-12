// Fantasy scoring: the catalogue of stats a league can score, the common presets, and
// the one function that turns stats + rules into points. Pure and client-safe; tested.
//
// A league's rules are rows of (statKey, points) — see FantasyScoringRule. Points per
// stat unit: "passingYards" is per yard (0.04 = 1 pt per 25), "passingTd" is per TD.

export const STAT_KEYS = [
  "passingYards",
  "passingTd",
  "interception",
  "rushingYards",
  "rushingTd",
  "reception",
  "receivingYards",
  "receivingTd",
  "fumbleLost",
  "twoPointConversion",
] as const;

export type StatKey = (typeof STAT_KEYS)[number];

export const STAT_LABELS: Record<StatKey, string> = {
  passingYards: "Passing yard",
  passingTd: "Passing TD",
  interception: "Interception thrown",
  rushingYards: "Rushing yard",
  rushingTd: "Rushing TD",
  reception: "Reception",
  receivingYards: "Receiving yard",
  receivingTd: "Receiving TD",
  fumbleLost: "Fumble lost",
  twoPointConversion: "2-pt conversion",
};

export type ScoringRules = Partial<Record<StatKey, number>>;

const BASE: ScoringRules = {
  passingYards: 0.04,
  passingTd: 4,
  interception: -2,
  rushingYards: 0.1,
  rushingTd: 6,
  receivingYards: 0.1,
  receivingTd: 6,
  fumbleLost: -2,
  twoPointConversion: 2,
};

/** The three lineups almost every league starts from. `custom` = edit from one of these. */
export const SCORING_PRESETS = {
  standard: { label: "Standard", rules: { ...BASE, reception: 0 } },
  halfPpr: { label: "Half PPR", rules: { ...BASE, reception: 0.5 } },
  ppr: { label: "PPR", rules: { ...BASE, reception: 1 } },
} as const satisfies Record<string, { label: string; rules: ScoringRules }>;

export type ScoringPreset = keyof typeof SCORING_PRESETS;

export function isScoringPreset(value: unknown): value is ScoringPreset {
  return typeof value === "string" && value in SCORING_PRESETS;
}

/** A player's counting stats for some span (a week, a season). Missing keys count as 0. */
export type StatLine = Partial<Record<StatKey, number>>;

/** stats × rules → points, rounded to 2 decimals. Unknown keys in either are ignored. */
export function scoreStatLine(stats: StatLine, rules: ScoringRules): number {
  let total = 0;
  for (const key of STAT_KEYS) {
    const n = stats[key];
    const pts = rules[key];
    if (n && pts) total += n * pts;
  }
  return Math.round(total * 100) / 100;
}

/** Rows ↔ object: the database stores rules as (statKey, points) rows. */
export function rulesFromRows(rows: { statKey: string; points: number }[]): ScoringRules {
  const rules: ScoringRules = {};
  for (const row of rows) {
    if ((STAT_KEYS as readonly string[]).includes(row.statKey)) rules[row.statKey as StatKey] = row.points;
  }
  return rules;
}

export function rulesToRows(rules: ScoringRules): { statKey: StatKey; points: number }[] {
  return STAT_KEYS.flatMap((statKey) =>
    rules[statKey] !== undefined ? [{ statKey, points: rules[statKey]! }] : [],
  );
}
