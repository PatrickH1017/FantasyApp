import Link from "next/link";
import { pointsLabel, recordLabel, sortImportedTable } from "@/lib/fantasy/history";
import type { TeamSeasonView } from "@/lib/queries/fantasy";

/** Final standings for a season entered by hand: no schedule to compute from, so it's the table as typed. */
export function ImportedSeasonTable({ teams, leagueId, year }: { teams: TeamSeasonView[]; leagueId: string; year: number }) {
  const rows = sortImportedTable(teams);
  const anyPoints = rows.some((t) => t.pointsFor !== null || t.pointsAgainst !== null);
  return (
    <div className="overflow-x-auto rounded-xl border border-edge bg-card">
      <table className="w-full text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            <th className="px-3 py-2">#</th>
            <th className="px-2 py-2">Team</th>
            <th className="px-2 py-2 text-right">Record</th>
            {anyPoints && <th className="px-2 py-2 text-right">PF</th>}
            {anyPoints && <th className="px-2 py-2 text-right">PA</th>}
            <th className="px-3 py-2 text-right">Playoffs</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-edge">
          {rows.map((t) => (
            <tr key={t.id} className={t.madePlayoffs === false ? "text-muted" : ""}>
              <td className="px-3 py-2 tabular-nums">{t.finalRank ?? "—"}</td>
              <td className="px-2 py-2">
                <Link href={`/fantasy/${leagueId}/${year}/teams/${t.id}`} className="font-medium hover:underline">
                  {t.name}
                </Link>
                {t.isChampion && " 🏆"}
              </td>
              <td className="px-2 py-2 text-right tabular-nums">{recordLabel(t)}</td>
              {anyPoints && <td className="px-2 py-2 text-right tabular-nums">{pointsLabel(t.pointsFor)}</td>}
              {anyPoints && <td className="px-2 py-2 text-right tabular-nums">{pointsLabel(t.pointsAgainst)}</td>}
              <td className="px-3 py-2 text-right text-xs">{t.madePlayoffs === null ? "N/A" : t.madePlayoffs ? "Yes" : "No"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
