import type { WeekStat } from "@/lib/queries/fantasy";

type Props = {
  stat: WeekStat | null;
  week: number;
  /** Put the fantasy points on the end — for lists without a points column of their own. */
  withPoints?: boolean;
  className?: string;
};

/**
 * A player's week in one line: who he plays, what he did, and (optionally) what it scored.
 * Before kickoff there is nothing to report, so the numbers read as dashes — a 0.0 next to
 * a player who hasn't taken a snap is the thing everyone misreads. Used by the lineup, the
 * roster and the free-agent list so they all say it the same way.
 *
 * The week and opponent are muted context; the stat line itself is full-contrast body text
 * — it's the part people are actually reading, and at this size dim grey is a squint.
 */
export function WeekStatLine({ stat, week, withPoints = false, className = "" }: Props) {
  if (!stat) return null;
  const played = stat.summary !== null;
  const title = played
    ? stat.simulated
      ? "Simulated — no live stats feed yet"
      : undefined
    : stat.status === "bye"
      ? "On his bye"
      : stat.status === "scheduled"
        ? "Hasn't played yet"
        : "No stats on file yet";
  return (
    <div className={`truncate text-xs ${className}`} title={title}>
      <span className="text-muted">
        Wk {week}
        {stat.opponent && ` · ${stat.opponent}`}
      </span>
      {stat.status !== "bye" && (
        <>
          <span className="text-muted"> · </span>
          <span className={played ? "" : "text-muted"}>{played ? stat.summary : "—"}</span>
          {withPoints && <span className="font-semibold tabular-nums"> · {stat.points === null ? "—" : stat.points.toFixed(1)}</span>}
        </>
      )}
    </div>
  );
}
