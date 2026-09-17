import { requireLeagueView } from "@/lib/fantasy/gate";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { leagueViewer } from "@/lib/fantasy/viewer";
import { getLeague, getLeagueHistory } from "@/lib/queries/fantasy";

type Props = { params: Promise<{ leagueId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leagueId } = await params;
  await requireLeagueView(leagueId);
  const league = await getLeague(leagueId);
  return { title: league ? `${league.name} · History` : "League history" };
}

const STATUS_LABEL: Record<string, string> = {
  SETUP: "Setting up",
  DRAFTING: "Drafting",
  IN_SEASON: "In season",
  PLAYOFFS: "Playoffs",
  COMPLETE: "Complete",
};

/**
 * The league's past (DESIGN_NOTES §11): every season, the all-time table, head-to-head and
 * the notable games — what the Hub used to show under an anchor, now its own page so the
 * Hub can be this season's dashboard. Same data, same sections, just moved.
 */
export default async function LeagueHistoryPage({ params }: Props) {
  const { leagueId } = await params;
  const { user } = await requireLeagueView(leagueId);
  const [league, history] = await Promise.all([getLeague(leagueId), getLeagueHistory(leagueId)]);
  if (!league) notFound();
  const { canRun } = await leagueViewer(user, { commissionerId: league.commissioner.id });
  // All-time sums skip imported seasons entered without the figure; an asterisk says so.
  const record = (f: (typeof history.franchises)[number]) =>
    f.unknownRecords === f.seasons ? "N/A" : `${f.wins}-${f.losses}${f.ties ? `-${f.ties}` : ""}${f.unknownRecords ? "*" : ""}`;
  const points = (f: (typeof history.franchises)[number]) => (f.unknownPoints === f.seasons ? "N/A" : `${f.pointsFor.toFixed(1)}${f.unknownPoints ? "*" : ""}`);
  const partial = history.franchises.some((f) => f.unknownRecords || f.unknownPoints);

  return (
    <main>
      <header className="mb-6">
        <h1 className="text-2xl font-bold">{league.name} · History</h1>
        <p className="mt-1 text-sm text-muted">Every season, all-time records, head-to-head and the games worth remembering.</p>
      </header>

      <section className="mb-8">
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Seasons</h2>
        {league.seasons.length > 0 && (
          <ul className="mb-3 divide-y divide-edge overflow-hidden rounded-xl border border-edge bg-card">
            {league.seasons.map((season) => (
              <li key={season.id}>
                <Link href={`/fantasy/${league.id}/${season.year}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-hover">
                  <span className="font-medium">{season.year}</span>
                  <span className="text-xs text-muted">{season.imported ? `imported${season.importedFrom ? ` from ${season.importedFrom}` : ""}` : (STATUS_LABEL[season.status] ?? season.status)}</span>
                  <span className="ml-auto text-sm text-accent">open →</span>
                </Link>
                {!season.imported && season.status === "COMPLETE" && (
                  <Link href={`/fantasy/${league.id}/${season.year}/recap`} className="block border-t border-edge px-3 py-1.5 text-xs text-accent hover:bg-hover">
                    {season.year} in review →
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3">
          {canRun && league.teams.length >= 2 && (
            <Link href={`/fantasy/${league.id}/import`} className="rounded-lg border border-edge bg-card px-3 py-1.5 text-sm font-medium hover:border-accent">
              Add a past season
            </Link>
          )}
        </div>
        {canRun && (league.teams.length < 2 ? (
          <p className="mt-2 text-sm text-muted">Add at least two franchises on the Hub to enter past seasons.</p>
        ) : (
          <p className="mt-2 text-xs text-muted">Coming over from ESPN, Sleeper or elsewhere? Enter the seasons you played there and the history carries on here.</p>
        ))}
      </section>

      {history.franchises.some((f) => f.seasons > 0) && (
        <section className="mb-8">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">All-time</h2>
          <div className="overflow-x-auto rounded-xl border border-edge bg-card">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2">Franchise</th>
                  <th className="px-2 py-2 text-right">Seasons</th>
                  <th className="px-2 py-2 text-right">Record</th>
                  <th className="px-2 py-2 text-right">PF</th>
                  <th className="px-2 py-2 text-right">Playoffs</th>
                  <th className="px-2 py-2 text-right">Titles</th>
                  <th className="px-3 py-2 text-right">Best year</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {history.franchises.map((f) => (
                  <tr key={f.teamId}>
                    <td className="px-3 py-2 font-medium">
                      {f.titles > 0 && "🏆".repeat(Math.min(f.titles, 3))}{" "}
                      <Link href={`/fantasy/${league.id}/franchises/${f.teamId}`} className="hover:underline">
                        {f.name}
                      </Link>
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.seasons}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{record(f)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{points(f)}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.playoffs}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{f.titles}</td>
                    <td className="px-3 py-2 text-right text-xs text-muted">{f.bestSeason ? `${f.bestSeason.pointsFor.toFixed(1)} (${f.bestSeason.year})` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {partial && <p className="mt-1 text-xs text-muted">* some seasons were entered without this figure; the total covers the seasons that have it.</p>}
          {history.champions.length > 0 && (
            <p className="mt-3 text-sm">
              <span className="font-medium">Champions:</span>{" "}
              {/* "2025 Fourth & Forever (MVP: Joe Burrow)" — the MVP only once one is named. */}
              <span className="text-muted">{history.champions.map((c) => `${c.year} ${c.name}${c.mvp ? ` (MVP: ${c.mvp.name})` : ""}`).join(" · ")}</span>
              {history.pointsRecord && (
                <>
                  {" "}
                  · <span className="font-medium">Most points in a season:</span>{" "}
                  <span className="text-muted">
                    {history.pointsRecord.name}, {history.pointsRecord.pointsFor.toFixed(1)} ({history.pointsRecord.year})
                  </span>
                </>
              )}
            </p>
          )}

          <h3 className="mt-5 mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
            Head-to-head (row vs column{history.imported.length ? " · seasons played here only" : ", all time"})
          </h3>
          <div className="overflow-x-auto rounded-xl border border-edge bg-card">
            <table className="text-xs">
              <thead>
                <tr>
                  <th className="px-2 py-1.5" />
                  {history.franchises.map((f) => (
                    <th key={f.teamId} className="max-w-20 truncate px-2 py-1.5 text-left font-medium text-muted" title={f.name}>
                      {f.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-edge">
                {history.franchises.map((row) => (
                  <tr key={row.teamId}>
                    <th className="max-w-28 truncate px-2 py-1.5 text-left font-medium" title={row.name}>
                      {row.name}
                    </th>
                    {history.franchises.map((col) => {
                      if (row.teamId === col.teamId) return <td key={col.teamId} className="px-2 py-1.5 text-center text-muted">—</td>;
                      const r = history.headToHead[`${row.teamId}|${col.teamId}`];
                      const tone = !r || r.wins === r.losses ? "text-muted" : r.wins > r.losses ? "text-accent" : "text-danger";
                      return (
                        <td key={col.teamId} className={`px-2 py-1.5 text-center tabular-nums ${tone}`}>
                          {r ? `${r.wins}-${r.losses}${r.ties ? `-${r.ties}` : ""}` : "—"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {history.notable.highestScoring.length > 0 && (
            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
              {(
                [
                  ["Highest scoring", history.notable.highestScoring],
                  ["Closest", history.notable.closest],
                  ["Biggest blowouts", history.notable.biggestBlowouts],
                ] as const
              ).map(([label, games]) => (
                <div key={label} className="rounded-xl border border-edge bg-card p-3">
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{label}</div>
                  <ol className="space-y-1 text-xs">
                    {games.map((g, i) => {
                      const h = history.teamSeasonNames[g.homeId];
                      const a = history.teamSeasonNames[g.awayId];
                      return (
                        <li key={i}>
                          <span className="font-medium">{h?.name}</span> {g.homeScore?.toFixed(1)} – {g.awayScore?.toFixed(1)}{" "}
                          <span className="font-medium">{a?.name}</span>
                          <span className="text-muted">
                            {" "}
                            · {h?.year} wk {g.week}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

    </main>
  );
}
