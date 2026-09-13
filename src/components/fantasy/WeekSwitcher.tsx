import { TabLink } from "@/components/TabLink";

type Props = {
  /** Every week the season has, in order. */
  weeks: number[];
  week: number;
  /** Weeks after this one are playoff rounds (labelled P1, P2…). */
  regularSeasonWeeks: number;
  /** Link for a week. The current week usually has the bare URL. */
  hrefFor: (week: number) => string;
  /** Right-hand note, e.g. "locks when scored". */
  note?: string;
};

/** "Wk 3" with ‹ › arrows — one week at a time, the way ESPN does it, instead of an 18-wide strip. */
export function WeekSwitcher({ weeks, week, regularSeasonWeeks, hrefFor, note }: Props) {
  const i = weeks.indexOf(week);
  const prev = i > 0 ? weeks[i - 1] : null;
  const next = i >= 0 && i < weeks.length - 1 ? weeks[i + 1] : null;
  const label = (w: number) => (w > regularSeasonWeeks ? `Playoffs · round ${w - regularSeasonWeeks}` : `Week ${w}`);
  const arrow = "flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-edge text-sm";

  return (
    <div className="mb-3 flex items-center gap-2">
      {prev === null ? (
        <span className={`${arrow} text-muted opacity-40`} aria-hidden="true">
          ‹
        </span>
      ) : (
        <TabLink href={hrefFor(prev)} aria-label={`Previous: ${label(prev)}`} className={`${arrow} text-muted hover:border-accent hover:text-fg`}>
          ‹
        </TabLink>
      )}
      <div className="min-w-0 flex-1 text-center">
        <div className="text-sm font-semibold">{label(week)}</div>
        {note && <div className="text-xs text-muted">{note}</div>}
      </div>
      {next === null ? (
        <span className={`${arrow} text-muted opacity-40`} aria-hidden="true">
          ›
        </span>
      ) : (
        <TabLink href={hrefFor(next)} aria-label={`Next: ${label(next)}`} className={`${arrow} text-muted hover:border-accent hover:text-fg`}>
          ›
        </TabLink>
      )}
    </div>
  );
}
