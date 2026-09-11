// One place for how each Sleeper injury designation looks. Used by the avatar badge/ring
// (ESPN-style letter on the headshot) and the text pill on player pages, so they can't
// drift apart. Client-safe.

export type InjuryStyle = {
  /** Short code that fits on a headshot: Q, D, O, IR, PUP, NA, DNR, SUS. */
  code: string;
  /** Full word for tooltips and screen readers. */
  label: string;
  /** Solid fill for the corner badge. */
  badge: string;
  /** Ring drawn around the headshot. */
  ring: string;
  /** Soft background + text for the inline pill. */
  pill: string;
};

const RED = {
  badge: "bg-red-600 text-white",
  ring: "ring-red-500",
  pill: "bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-200",
};

const STYLES: Record<string, InjuryStyle> = {
  Questionable: {
    code: "Q",
    label: "Questionable",
    badge: "bg-amber-500 text-white",
    ring: "ring-amber-400",
    pill: "bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-200",
  },
  Doubtful: {
    code: "D",
    label: "Doubtful",
    badge: "bg-orange-500 text-white",
    ring: "ring-orange-400",
    pill: "bg-orange-100 text-orange-800 dark:bg-orange-900/50 dark:text-orange-200",
  },
  Out: { code: "O", label: "Out", ...RED },
  IR: { code: "IR", label: "Injured Reserve", ...RED },
  PUP: { code: "PUP", label: "Physically Unable to Perform", ...RED },
  NA: { code: "NA", label: "Not active", ...RED },
  DNR: { code: "DNR", label: "Did not report", ...RED },
  Sus: {
    code: "SUS",
    label: "Suspended",
    badge: "bg-purple-600 text-white",
    ring: "ring-purple-500",
    pill: "bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200",
  },
};

/** Style for a designation, or null when the player is healthy. Unknown codes get a neutral gray. */
export function injuryStyle(status: string | null | undefined): InjuryStyle | null {
  if (!status) return null;
  return (
    STYLES[status] ?? {
      code: status.slice(0, 3).toUpperCase(),
      label: status,
      badge: "bg-gray-600 text-white",
      ring: "ring-gray-400",
      pill: "bg-gray-200 text-gray-800 dark:bg-gray-700 dark:text-gray-100",
    }
  );
}
