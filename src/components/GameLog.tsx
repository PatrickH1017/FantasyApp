import type { GameLogRow } from "@/lib/fantasy/gamelog";
import { totalPoints } from "@/lib/fantasy/gamelog";

type Props = { season: number; rows: GameLogRow[]; position: string; compact?: boolean };

/**
 * Week-by-week: every week of the season with the opponent (or BYE), and the stat line +
 * fantasy points under the three common scorings for the weeks that have been played.
 * Plain markup, so the player page and the overlay both use it.
 */
export function GameLog({ season, rows, position, compact = false }: Props) {
  const totals = totalPoints(rows);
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
      <div className="overflow-x-auto rounded-xl border border-edge bg-card">
        <table className="w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-3 py-2">Wk</th>
              <th className="px-2 py-2">Opp</th>
              <th className="px-2 py-2">{position === "DEF" ? "Line" : "Stats"}</th>
              <th className="px-2 py-2 text-right">Std</th>
              <th className="px-2 py-2 text-right">½ PPR</th>
              <th className="px-3 py-2 text-right">PPR</th>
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
                  {r.points ? (
                    <>
                      <td className={`px-2 ${pad} text-right tabular-nums`}>{r.points.standard.toFixed(1)}</td>
                      <td className={`px-2 ${pad} text-right tabular-nums`}>{r.points.halfPpr.toFixed(1)}</td>
                      <td className={`px-3 ${pad} text-right tabular-nums font-medium`}>{r.points.ppr.toFixed(1)}</td>
                    </>
                  ) : (
                    <td className={`px-3 ${pad} text-right text-xs`} colSpan={3}>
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
              <td className="px-2 py-2 text-right tabular-nums">{totals.standard.toFixed(1)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{totals.halfPpr.toFixed(1)}</td>
              <td className="px-3 py-2 text-right tabular-nums">{totals.ppr.toFixed(1)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
