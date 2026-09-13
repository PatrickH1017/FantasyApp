import type { GameLogRow } from "@/lib/fantasy/gamelog";
import { statCategories, totalPoints } from "@/lib/fantasy/gamelog";
import type { ScoringStyle } from "@/lib/fantasy/scoring";

type Props = {
  season: number;
  rows: GameLogRow[];
  position: string;
  compact?: boolean;
  /** Inside a league, show that league's scoring only — three columns of what-ifs is noise
      when you know what your league pays. Omitted (a player page): all three. */
  scoring?: ScoringStyle | null;
};

const PRESETS: Record<ScoringStyle, string> = { standard: "Std", halfPpr: "½ PPR", ppr: "PPR" };

/**
 * Week-by-week: every week of the season with the opponent (or BYE), and the stat line +
 * fantasy points under the three common scorings for the weeks that have been played.
 * Plain markup, so the player page and the overlay both use it.
 */
export function GameLog({ season, rows, position, compact = false, scoring }: Props) {
  const totals = totalPoints(rows);
  const columns: ScoringStyle[] = scoring ? [scoring] : ["standard", "halfPpr", "ppr"];
  const projected = rows.filter((r) => r.projected !== null);
  const anySimulated = rows.some((r) => r.simulated);
  const feed = rows.find((r) => r.source)?.source ?? null;
  const pad = compact ? "py-1" : "py-1.5";
  return (
    <section className={compact ? "" : "mb-8"}>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">
          {season} game log
          <span className="ml-2 font-normal normal-case tracking-normal">{totals.games} games played</span>
        </h2>
        {anySimulated && (
          <span className="rounded-full border border-edge px-1.5 py-px text-[10px] font-semibold uppercase tracking-wide text-muted" title="Numbers from the fantasy preview, not real games">
            {feed ? "feed trial · scrambled" : "simulated"}
          </span>
        )}
      </div>
      {/* What the stat column can say for this position — so a blank or a dash reads as
          "nothing on file", not "this stat isn't listed". */}
      <p className="mb-2 text-xs text-muted">
        Shows {statCategories(position).join(" · ")}. Only what he did appears; &ldquo;—&rdquo; is a game with nothing on file, and a blank week hasn&apos;t been played.
      </p>
      <div className="overflow-x-auto rounded-xl border border-edge bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">Wk</th>
              <th className="px-2 py-2">Opp</th>
              <th className="px-2 py-2">{position === "DEF" ? "Line" : "Stats"}</th>
              <th className="px-2 py-2 text-right">Proj</th>
              {columns.map((c, i) => (
                <th key={c} className={`${i === columns.length - 1 ? "px-3" : "px-2"} py-2 text-right`}>
                  {PRESETS[c]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-edge">
            {rows.map((r) => {
              const dim = r.bye || !r.played;
              return (
                <tr key={r.week} className={dim ? "text-muted" : ""}>
                  <td className={`px-3 ${pad} tabular-nums`}>{r.week}</td>
                  <td className={`px-2 ${pad} whitespace-nowrap ${r.bye ? "italic" : ""}`}>{r.opponent ?? "—"}</td>
                  <td className={`px-2 ${pad}`}>{r.bye ? "" : r.played ? r.summary : r.isOver ? "—" : ""}</td>
                  {/* Projected sits next to the real thing, the way it does on a lineup. */}
                  <td className={`px-2 ${pad} text-right tabular-nums text-muted`}>{r.bye ? "" : (r.projected?.toFixed(1) ?? "—")}</td>
                  {r.points ? (
                    columns.map((c, i) => (
                      <td key={c} className={`${i === columns.length - 1 ? "px-3 font-medium" : "px-2"} ${pad} text-right tabular-nums`}>
                        {r.points![c].toFixed(1)}
                      </td>
                    ))
                  ) : (
                    <td className={`px-3 ${pad} text-right text-xs`} colSpan={columns.length}>
                      {r.bye ? "" : r.isOver ? "—" : ""}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
          <tfoot className="border-t border-edge text-xs font-semibold">
            <tr>
              <td className="px-3 py-2" colSpan={3}>
                Season
              </td>
              <td className="px-2 py-2 text-right tabular-nums text-muted">
                {projected.length === 0 ? "—" : projected.reduce((a, r) => a + r.projected!, 0).toFixed(1)}
              </td>
              {columns.map((c, i) => (
                <td key={c} className={`${i === columns.length - 1 ? "px-3" : "px-2"} py-2 text-right tabular-nums`}>
                  {totals[c].toFixed(1)}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
