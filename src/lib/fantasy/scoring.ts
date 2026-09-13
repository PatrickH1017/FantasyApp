// Fantasy scoring: the catalogue of stats a league can score, the common presets, and
// the one function that turns stats + rules into points. Pure and client-safe; tested.
//
// A league's rules are rows of (statKey, points) — see FantasyScoringRule. Points per
// stat unit: "passingYards" is per yard (0.04 = 1 pt per 25), "passingTd" is per TD.
// Kicking and team-defense keys follow the ESPN standard; the points-allowed tiers are
// flags (0 or 1) derived from the raw points a defense gave up, so they stay linear.

export const STAT_KEYS = [
  // Offense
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
  // Kicking
  "fgMadeShort",
  "fgMadeMid",
  "fgMadeLong",
  "fgMissed",
  "xpMade",
  // Team defense / special teams
  "sack",
  "defInterception",
  "fumbleRecovery",
  "defTd",
  "safety",
  "blockedKick",
  "pointsAllowed0",
  "pointsAllowed1to6",
  "pointsAllowed7to13",
  "pointsAllowed14to20",
  "pointsAllowed21to27",
  "pointsAllowed28to34",
  "pointsAllowed35plus",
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
  fgMadeShort: "FG made, 0–39",
  fgMadeMid: "FG made, 40–49",
  fgMadeLong: "FG made, 50+",
  fgMissed: "FG missed",
  xpMade: "Extra point",
  sack: "Sack",
  defInterception: "Interception",
  fumbleRecovery: "Fumble recovery",
  defTd: "Defensive / ST TD",
  safety: "Safety",
  blockedKick: "Blocked kick",
  pointsAllowed0: "0 points allowed",
  pointsAllowed1to6: "1–6 points allowed",
  pointsAllowed7to13: "7–13 points allowed",
  pointsAllowed14to20: "14–20 points allowed",
  pointsAllowed21to27: "21–27 points allowed",
  pointsAllowed28to34: "28–34 points allowed",
  pointsAllowed35plus: "35+ points allowed",
};

/** For the settings page: the catalogue in three blocks. */
export const STAT_GROUPS: { label: string; keys: StatKey[] }[] = [
  { label: "Offense", keys: ["passingYards", "passingTd", "interception", "rushingYards", "rushingTd", "reception", "receivingYards", "receivingTd", "fumbleLost", "twoPointConversion"] },
  { label: "Kicking", keys: ["fgMadeShort", "fgMadeMid", "fgMadeLong", "fgMissed", "xpMade"] },
  {
    label: "Team defense",
    keys: ["sack", "defInterception", "fumbleRecovery", "defTd", "safety", "blockedKick", "pointsAllowed0", "pointsAllowed1to6", "pointsAllowed7to13", "pointsAllowed14to20", "pointsAllowed21to27", "pointsAllowed28to34", "pointsAllowed35plus"],
  },
];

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
  fgMadeShort: 3,
  fgMadeMid: 4,
  fgMadeLong: 5,
  fgMissed: -1,
  xpMade: 1,
  sack: 1,
  defInterception: 2,
  fumbleRecovery: 2,
  defTd: 6,
  safety: 2,
  blockedKick: 2,
  pointsAllowed0: 10,
  pointsAllowed1to6: 7,
  pointsAllowed7to13: 4,
  pointsAllowed14to20: 1,
  pointsAllowed21to27: 0,
  pointsAllowed28to34: -1,
  pointsAllowed35plus: -4,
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

/**
 * A player's counting stats for some span (a week, a season). Missing keys count as 0.
 * `pointsAllowed` is the raw figure for a defense; scoring reads the tier flag derived
 * from it (see withDerived), so a line can carry either or both.
 */
export type StatLine = Partial<Record<StatKey, number>> & { pointsAllowed?: number | null };

const POINTS_ALLOWED_TIERS: StatKey[] = ["pointsAllowed0", "pointsAllowed1to6", "pointsAllowed7to13", "pointsAllowed14to20", "pointsAllowed21to27", "pointsAllowed28to34", "pointsAllowed35plus"];

/** Which tier a defense's points-allowed lands in. */
export function pointsAllowedTier(pointsAllowed: number): StatKey {
  if (pointsAllowed <= 0) return "pointsAllowed0";
  if (pointsAllowed <= 6) return "pointsAllowed1to6";
  if (pointsAllowed <= 13) return "pointsAllowed7to13";
  if (pointsAllowed <= 20) return "pointsAllowed14to20";
  if (pointsAllowed <= 27) return "pointsAllowed21to27";
  if (pointsAllowed <= 34) return "pointsAllowed28to34";
  return "pointsAllowed35plus";
}

/** Adds the points-allowed tier flag when a line carries a raw pointsAllowed. */
export function withDerived(line: StatLine): StatLine {
  if (line.pointsAllowed === null || line.pointsAllowed === undefined) return line;
  const out: StatLine = { ...line };
  for (const tier of POINTS_ALLOWED_TIERS) delete out[tier];
  out[pointsAllowedTier(line.pointsAllowed)] = 1;
  return out;
}

/** stats × rules → points, rounded to 2 decimals. Unknown keys in either are ignored. */
export function scoreStatLine(stats: StatLine, rules: ScoringRules): number {
  const line = withDerived(stats);
  let total = 0;
  for (const key of STAT_KEYS) {
    const n = line[key];
    const pts = rules[key];
    if (n && pts) total += n * pts;
  }
  return Math.round(total * 100) / 100;
}

/** The three scorings everyone knows. A league on anything else has none of them. */
export type ScoringStyle = "standard" | "halfPpr" | "ppr";

/**
 * Which one a league's rules read as — the reception value is the whole difference between
 * them. Custom rules (0.75 a catch, say) return null, and callers fall back to showing all
 * three rather than claiming a league is something it isn't.
 */
export function scoringStyle(rules: ScoringRules): ScoringStyle | null {
  const r = rules.reception ?? 0;
  if (r === 0) return "standard";
  if (r === 0.5) return "halfPpr";
  if (r === 1) return "ppr";
  return null;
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

/**
 * The PlayerWeekStat / PlayerSeasonStat columns are plural nouns ("passingTds"); the
 * scoring keys are per-unit ("passingTd"). One mapping, used both ways. The
 * points-allowed tiers have no column — they come from the raw `pointsAllowed`.
 */
export const STAT_COLUMNS = {
  passingYards: "passingYards",
  passingTd: "passingTds",
  interception: "interceptions",
  rushingYards: "rushingYards",
  rushingTd: "rushingTds",
  reception: "receptions",
  receivingYards: "receivingYards",
  receivingTd: "receivingTds",
  fumbleLost: "fumblesLost",
  twoPointConversion: "twoPointConversions",
  fgMadeShort: "fgMadeShort",
  fgMadeMid: "fgMadeMid",
  fgMadeLong: "fgMadeLong",
  fgMissed: "fgMissed",
  xpMade: "xpMade",
  sack: "sacks",
  defInterception: "defInterceptions",
  fumbleRecovery: "fumbleRecoveries",
  defTd: "defTds",
  safety: "safeties",
  blockedKick: "blockedKicks",
} as const;

export type ColumnKey = keyof typeof STAT_COLUMNS;
export type StatColumn = (typeof STAT_COLUMNS)[ColumnKey];
export type StatRow = Record<StatColumn, number> & { pointsAllowed: number | null };

const COLUMN_KEYS = Object.keys(STAT_COLUMNS) as ColumnKey[];

/** A database stat row → the StatLine scoreStatLine() takes (tier flag included). */
export function statLineFromRow(row: Partial<StatRow>): StatLine {
  const line: StatLine = {};
  for (const key of COLUMN_KEYS) line[key] = row[STAT_COLUMNS[key]] ?? 0;
  line.pointsAllowed = row.pointsAllowed ?? null;
  return withDerived(line);
}

/** The reverse: a StatLine → the columns to write. Missing keys become 0; tiers aren't stored. */
export function statRowFromLine(line: StatLine): StatRow {
  const row = { pointsAllowed: line.pointsAllowed ?? null } as StatRow;
  for (const key of COLUMN_KEYS) row[STAT_COLUMNS[key]] = line[key] ?? 0;
  return row;
}
